const puppeteer = require('puppeteer');
const xlsx = require('xlsx');
const fs = require('fs');

async function scrapeGoogleCareers(url) {
    let browser;
    try {
        console.log('Launching browser...');

        // Launch Puppeteer browser
        browser = await puppeteer.launch({
            headless: 'new',
            args: ['--no-sandbox', '--disable-setuid-sandbox'],
            protocolTimeout: 120000
        });

        const page = await browser.newPage();

        // Enable console log forwarding from browser
        page.on('console', msg => {
            const text = msg.text();
            const type = msg.type();
            if (type === 'error' || text.includes('Error') || text.includes('Found') || text.includes('Processing') || text.includes('Card')) {
                console.log(`Browser [${type}]:`, text);
            }
        });

        // Set viewport and user agent
        await page.setViewport({ width: 1920, height: 1080 });
        await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36');

        console.log('Navigating to:', url);

        // Navigate to the page
        await page.goto(url, {
            waitUntil: 'networkidle2',
            timeout: 60000
        });

        console.log('Page loaded. Waiting for job listings to appear...');

        // Wait for job listings to load
        try {
            await page.waitForSelector('.gc-card, [role="listitem"], .lLd3Je', { timeout: 15000 });
            console.log('Job listings found!');
        } catch (e) {
            console.log('Timeout waiting for job cards, proceeding anyway...');
        }

        // Small wait to ensure all content is loaded
        await new Promise(resolve => setTimeout(resolve, 3000));

        // Scroll to load more jobs if lazy loading is implemented
        await autoScroll(page);

        console.log('Extracting job data...');

        // Extract job data from the page
        const jobs = await page.evaluate(() => {
            const jobCards = [];

            // Find all job cards - Google uses various selectors
            const possibleSelectors = [
                '.gc-card',
                '[role="listitem"]',
                '.lLd3Je',
                'li.lLd3Je',
                'div[data-job-id]'
            ];

            let cards = [];
            for (const selector of possibleSelectors) {
                const elements = document.querySelectorAll(selector);
                console.log(`Trying selector "${selector}": found ${elements.length} elements`);
                if (elements.length > 0) {
                    cards = Array.from(elements);
                    console.log(`Using selector: ${selector} - Found ${cards.length} job cards`);
                    break;
                }
            }

            console.log(`Processing ${cards.length} job cards...`);

            cards.forEach((card, index) => {
                try {
                    if (index < 3) console.log(`Processing card ${index}...`);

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

                    const getLink = (selectors) => {
                        for (const selector of selectors) {
                            const element = card.querySelector(selector);
                            if (element) {
                                const href = element.getAttribute('href');
                                if (href) return href;
                            }
                        }
                        return '';
                    };

                    // Get all text content from the card
                    const allText = card.textContent || '';

                    // Extract job title
                    const jobTitle = getText([
                        'h3',
                        '.gc-card__title',
                        'a[role="link"] h3',
                        '[role="heading"]',
                        'h2',
                        'h4'
                    ]);

                    if (index < 3) console.log(`Card ${index} job title: "${jobTitle}"`);

                    // Extract location
                    const location = getText([
                        '.gc-card__location',
                        'span[aria-label*="location"]',
                        'span[aria-label*="Location"]',
                        '.sMzDkb'
                    ]);

                    // Extract job category/type
                    const category = getText([
                        '.gc-card__category',
                        'span[aria-label*="category"]',
                        'span[aria-label*="Category"]'
                    ]);

                    // Extract minimum qualifications
                    const qualifications = getText([
                        '.gc-card__qualifications',
                        'div[aria-label*="qualifications"]',
                        'div[aria-label*="Qualifications"]'
                    ]);

                    // Extract job link
                    let jobLink = getLink([
                        'a[role="link"]',
                        'a',
                        'a[href*="jobs"]'
                    ]);

                    // Get job ID if available
                    const jobId = card.getAttribute('data-job-id') || '';

                    // Extract experience level from text
                    const experienceLevels = ['Entry', 'Mid', 'Senior', 'Lead', 'Principal', 'Staff'];
                    let experienceLevel = 'Not specified';
                    for (const level of experienceLevels) {
                        if (allText.includes(level)) {
                            experienceLevel = level;
                            break;
                        }
                    }

                    // Extract common tech skills
                    const techKeywords = ['Java', 'Python', 'JavaScript', 'React', 'Angular', 'Node',
                                         'AWS', 'Azure', 'GCP', 'Docker', 'Kubernetes', 'SQL', 'MongoDB',
                                         'TypeScript', 'Vue', 'C++', 'C#', '.NET', 'PHP', 'Ruby', 'Go',
                                         'Rust', 'Django', 'Flask', 'Spring', 'Machine Learning', 'AI',
                                         'TensorFlow', 'PyTorch', 'Data Science', 'Cloud', 'DevOps'];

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

                    // Extract department
                    const departments = ['Engineering', 'Product', 'Design', 'Sales', 'Marketing',
                                       'Legal', 'Finance', 'HR', 'Operations', 'Research'];
                    let department = 'Not specified';
                    for (const dept of departments) {
                        if (allText.includes(dept)) {
                            department = dept;
                            break;
                        }
                    }

                    // Only add if we have at least a job title
                    if (jobTitle && jobTitle.length > 2) {
                        if (index < 3) console.log(`Adding card ${index} to results`);

                        // Create full job link
                        let fullJobLink = jobLink;
                        if (jobLink && !jobLink.startsWith('http')) {
                            fullJobLink = `https://www.google.com${jobLink}`;
                        }

                        jobCards.push({
                            'Job Title': jobTitle,
                            'Location': location || 'Not specified',
                            'Category': category || 'Not specified',
                            'Department': department,
                            'Experience Level': experienceLevel,
                            'Skills': skills || 'Not specified',
                            'Qualifications': qualifications.substring(0, 500) || 'Not specified',
                            'Job Link': fullJobLink || 'N/A',
                            'Job ID': jobId || 'N/A'
                        });
                    }
                } catch (error) {
                    console.error(`Error extracting job ${index}:`, error.message);
                }
            });

            console.log(`Returning ${jobCards.length} jobs from page.evaluate`);
            return jobCards;
        });

        console.log(`Found ${jobs.length} jobs`);

        if (jobs.length === 0) {
            console.log('\nNo jobs found. Saving page screenshot and HTML for debugging...');

            // Save screenshot
            await page.screenshot({ path: 'google_debug_screenshot.png', fullPage: true });
            console.log('Saved screenshot to google_debug_screenshot.png');

            // Save HTML
            const html = await page.content();
            fs.writeFileSync('google_debug_page.html', html);
            console.log('Saved HTML to google_debug_page.html');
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
                const maxAttempts = 25;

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

function saveToExcel(data, filename = 'google_careers_jobs.xlsx') {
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
            { wch: 25 }, // Location
            { wch: 20 }, // Category
            { wch: 20 }, // Department
            { wch: 15 }, // Experience Level
            { wch: maxWidth }, // Skills
            { wch: maxWidth }, // Qualifications
            { wch: 60 }, // Job Link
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
        const url = process.argv[2] || 'https://www.google.com/about/careers/applications/jobs/results';

        console.log('='.repeat(60));
        console.log('Google Careers Job Scraper (Puppeteer Version)');
        console.log('='.repeat(60));

        // Scrape jobs
        const jobs = await scrapeGoogleCareers(url);

        if (jobs.length > 0) {
            // Generate filename with timestamp
            const timestamp = new Date().toISOString().replace(/:/g, '-').split('.')[0];
            const filename = `google_careers_jobs_${timestamp}.xlsx`;

            // Save to Excel
            saveToExcel(jobs, filename);

            console.log('='.repeat(60));
            console.log('Scraping completed successfully!');
            console.log(`Total jobs scraped: ${jobs.length}`);
            console.log(`Output file: ${filename}`);
            console.log('='.repeat(60));
        } else {
            console.log('\nNo jobs were scraped. Please check:');
            console.log('- google_debug_screenshot.png (visual representation)');
            console.log('- google_debug_page.html (page source)');
        }

    } catch (error) {
        console.error('\nScraping failed:', error.message);
        process.exit(1);
    }
}

// Run the scraper
main();
