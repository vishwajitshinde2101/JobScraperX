const puppeteer = require('puppeteer');
const xlsx = require('xlsx');
const fs = require('fs');

// LinkedIn credentials (hardcoded as requested)
const LINKEDIN_EMAIL = 'vishwajitshinde2101@gmail.com';
const LINKEDIN_PASSWORD = 'Vishwajit@@##$$12';

async function loginToLinkedIn(page) {
    try {
        console.log('Navigating to LinkedIn login page...');
        await page.goto('https://www.linkedin.com/login', {
            waitUntil: 'networkidle2',
            timeout: 60000
        });

        console.log('Filling in credentials...');

        // Fill in email
        await page.waitForSelector('#username', { timeout: 10000 });
        await page.type('#username', LINKEDIN_EMAIL, { delay: 100 });

        // Fill in password
        await page.type('#password', LINKEDIN_PASSWORD, { delay: 100 });

        // Click login button
        await page.click('button[type="submit"]');

        console.log('Logging in...');

        // Wait for navigation after login
        await page.waitForNavigation({ waitUntil: 'networkidle2', timeout: 30000 });

        console.log('Login successful!');

        // Small wait to ensure session is established
        await new Promise(resolve => setTimeout(resolve, 3000));

        return true;
    } catch (error) {
        console.error('Login failed:', error.message);
        return false;
    }
}

async function scrapeLinkedInJobs(url) {
    let browser;
    try {
        console.log('Launching browser...');

        // Launch Puppeteer browser
        browser = await puppeteer.launch({
            headless: 'new',
            args: [
                '--no-sandbox',
                '--disable-setuid-sandbox',
                '--disable-blink-features=AutomationControlled'
            ],
            protocolTimeout: 120000
        });

        const page = await browser.newPage();

        // Set viewport and realistic user agent
        await page.setViewport({ width: 1920, height: 1080 });
        await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36');

        // Set extra headers to appear more like a real browser
        await page.setExtraHTTPHeaders({
            'Accept-Language': 'en-US,en;q=0.9',
            'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8'
        });

        // Login to LinkedIn
        const loginSuccess = await loginToLinkedIn(page);

        if (!loginSuccess) {
            throw new Error('Failed to login to LinkedIn');
        }

        console.log('Navigating to jobs page:', url);

        // Navigate to the jobs URL
        await page.goto(url, {
            waitUntil: 'networkidle2',
            timeout: 60000
        });

        console.log('Page loaded. Waiting for job listings...');

        // Wait for job listings to load
        try {
            await page.waitForSelector('.jobs-search-results__list-item, .scaffold-layout__list-item', { timeout: 10000 });
            console.log('Job listings found!');
        } catch (e) {
            console.log('Timeout waiting for job cards, proceeding anyway...');
        }

        // Small wait
        await new Promise(resolve => setTimeout(resolve, 3000));

        // Scroll to load more jobs
        await autoScroll(page);

        console.log('Extracting job data...');

        // Extract job data from the page
        const jobs = await page.evaluate(() => {
            const jobCards = [];

            // Find all job cards - LinkedIn uses various selectors
            const possibleSelectors = [
                '.jobs-search-results__list-item',
                '.scaffold-layout__list-item',
                'li.jobs-search-results__list-item',
                'div[data-job-id]'
            ];

            let cards = [];
            for (const selector of possibleSelectors) {
                const elements = document.querySelectorAll(selector);
                if (elements.length > 0) {
                    cards = Array.from(elements);
                    console.log(`Found ${cards.length} job cards with selector: ${selector}`);
                    break;
                }
            }

            cards.forEach((card, index) => {
                try {
                    // Helper function to safely get text content
                    const getText = (selectors) => {
                        for (const selector of selectors) {
                            const element = card.querySelector(selector);
                            if (element && element.textContent.trim()) {
                                return element.textContent.trim();
                            }
                        }
                        return '';
                    };

                    // Extract job title
                    const jobTitle = getText([
                        '.job-card-list__title',
                        'h3.base-search-card__title',
                        'a.job-card-container__link',
                        '.artdeco-entity-lockup__title'
                    ]);

                    // Extract company name
                    const company = getText([
                        '.job-card-container__company-name',
                        'h4.base-search-card__subtitle',
                        '.artdeco-entity-lockup__subtitle'
                    ]);

                    // Extract location
                    const location = getText([
                        '.job-card-container__metadata-item',
                        '.base-search-card__metadata',
                        '.artdeco-entity-lockup__caption'
                    ]);

                    // Extract posted time
                    const postedDate = getText([
                        'time',
                        '.job-card-container__listed-time',
                        '.job-search-card__listdate'
                    ]);

                    // Get job link
                    const linkElement = card.querySelector('a[href*="/jobs/view/"]');
                    const jobLink = linkElement ? linkElement.getAttribute('href') : '';

                    // Get job ID
                    const jobId = card.getAttribute('data-job-id') ||
                                 card.getAttribute('data-occludable-job-id') || '';

                    // Extract all text for skills detection
                    const allText = card.textContent || '';

                    // Extract common tech skills
                    const techKeywords = ['Java', 'Python', 'JavaScript', 'React', 'Angular', 'Node',
                                         'AWS', 'Azure', 'Docker', 'Kubernetes', 'SQL', 'MongoDB',
                                         'TypeScript', 'Vue', 'C++', 'C#', '.NET', 'PHP', 'Ruby',
                                         'Go', 'Rust', 'Django', 'Flask', 'Spring', 'Hibernate'];

                    const foundSkills = [];
                    for (const keyword of techKeywords) {
                        // Escape special regex characters
                        const escapedKeyword = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                        const regex = new RegExp(`\\b${escapedKeyword}\\b`, 'i');
                        if (regex.test(allText) && !foundSkills.includes(keyword)) {
                            foundSkills.push(keyword);
                        }
                    }
                    const skills = foundSkills.join(', ');

                    // Only add if we have at least a job title
                    if (jobTitle && jobTitle.length > 2) {
                        jobCards.push({
                            'Job Title': jobTitle,
                            'Company': company || 'Not specified',
                            'Location': location || 'Not specified',
                            'Skills': skills || 'Not specified',
                            'Job Link': jobLink ? (jobLink.startsWith('http') ? jobLink : `https://www.linkedin.com${jobLink}`) : `https://www.linkedin.com/jobs/view/${jobId}`,
                            'Posted Date': postedDate || 'Not specified',
                            'Job ID': jobId
                        });
                    }
                } catch (error) {
                    console.error(`Error extracting job ${index}:`, error.message);
                }
            });

            return jobCards;
        });

        console.log(`Found ${jobs.length} jobs`);

        if (jobs.length === 0) {
            console.log('\nNo jobs found. Saving page screenshot and HTML for debugging...');

            // Save screenshot
            await page.screenshot({ path: 'linkedin_debug_screenshot.png', fullPage: true });
            console.log('Saved screenshot to linkedin_debug_screenshot.png');

            // Save HTML
            const html = await page.content();
            fs.writeFileSync('linkedin_debug_page.html', html);
            console.log('Saved HTML to linkedin_debug_page.html');
        }

        await browser.close();
        return jobs;

    } catch (error) {
        console.error('Error scraping data:', error.message);
        if (browser) {
            await browser.close();
        }
        throw error;
    }
}

// Auto-scroll function to load lazy-loaded content
async function autoScroll(page) {
    try {
        await page.evaluate(async () => {
            await new Promise((resolve) => {
                let totalHeight = 0;
                const distance = 300;
                let scrollAttempts = 0;
                const maxAttempts = 20;

                const timer = setInterval(() => {
                    const scrollHeight = document.body.scrollHeight;
                    window.scrollBy(0, distance);
                    totalHeight += distance;
                    scrollAttempts++;

                    if (totalHeight >= scrollHeight || scrollAttempts >= maxAttempts) {
                        clearInterval(timer);
                        resolve();
                    }
                }, 100);
            });
        });
    } catch (error) {
        console.log('Scroll interrupted, continuing with available data...');
    }
}

function saveToExcel(data, filename = 'linkedin_jobs.xlsx') {
    try {
        console.log(`Saving ${data.length} jobs to ${filename}...`);

        // Create a new workbook
        const workbook = xlsx.utils.book_new();

        // Convert JSON data to worksheet
        const worksheet = xlsx.utils.json_to_sheet(data);

        // Auto-size columns
        const maxWidth = 50;
        const wscols = [
            { wch: 40 }, // Job Title
            { wch: 25 }, // Company
            { wch: 20 }, // Location
            { wch: maxWidth }, // Skills
            { wch: 60 }, // Job Link
            { wch: 20 }, // Posted Date
            { wch: 20 }  // Job ID
        ];
        worksheet['!cols'] = wscols;

        // Add worksheet to workbook
        xlsx.utils.book_append_sheet(workbook, worksheet, 'Jobs');

        // Write to file
        xlsx.writeFile(workbook, filename);

        console.log(`Successfully saved to ${filename}`);

    } catch (error) {
        console.error('Error saving to Excel:', error.message);
        throw error;
    }
}

// Main function
async function main() {
    try {
        // Get URL from command line argument or use default
        const url = process.argv[2] || 'https://www.linkedin.com/jobs/search/?keywords=java%20developer';

        console.log('='.repeat(60));
        console.log('LinkedIn Job Scraper (Puppeteer Version)');
        console.log('='.repeat(60));

        // Scrape jobs
        const jobs = await scrapeLinkedInJobs(url);

        if (jobs.length > 0) {
            // Generate filename with timestamp
            const timestamp = new Date().toISOString().replace(/:/g, '-').split('.')[0];
            const filename = `linkedin_jobs_${timestamp}.xlsx`;

            // Save to Excel
            saveToExcel(jobs, filename);

            console.log('='.repeat(60));
            console.log('Scraping completed successfully!');
            console.log(`Total jobs scraped: ${jobs.length}`);
            console.log(`Output file: ${filename}`);
            console.log('='.repeat(60));
        } else {
            console.log('\nNo jobs were scraped. Please check:');
            console.log('- linkedin_debug_screenshot.png (visual representation)');
            console.log('- linkedin_debug_page.html (page source)');
        }

    } catch (error) {
        console.error('\nScraping failed:', error.message);
        process.exit(1);
    }
}

// Run the scraper
main();
