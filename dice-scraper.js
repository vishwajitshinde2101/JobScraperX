const puppeteer = require('puppeteer');
const xlsx = require('xlsx');
const fs = require('fs');

async function scrapeDiceJobs(url) {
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
            await page.waitForSelector('[data-cy="card-title"], .card, article', { timeout: 15000 });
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

            // Find all job links directly - Dice uses data-testid for job detail links
            const possibleSelectors = [
                '[data-testid="job-search-job-detail-link"]',
                'a[href*="/job-detail/"]',
                '[data-cy="card-title"] a',
                'a[aria-label*="Java"]',
                'a[aria-label*="Developer"]'
            ];

            let jobLinks = [];
            for (const selector of possibleSelectors) {
                const elements = document.querySelectorAll(selector);
                console.log(`Trying selector "${selector}": found ${elements.length} elements`);
                if (elements.length > 0) {
                    jobLinks = Array.from(elements);
                    console.log(`Using selector: ${selector} - Found ${jobLinks.length} job links`);
                    break;
                }
            }

            console.log(`Processing ${jobLinks.length} job links...`);

            jobLinks.forEach((link, index) => {
                try {
                    if (index < 5) console.log(`Processing job link ${index}...`);

                    // Get job title from link text or aria-label
                    const jobTitle = link.textContent.trim() || link.getAttribute('aria-label') || '';

                    if (index < 5) console.log(`Job ${index} title: "${jobTitle}"`);

                    // Get job link
                    let jobLink = link.getAttribute('href') || '';
                    let fullJobLink = jobLink;
                    if (jobLink && !jobLink.startsWith('http')) {
                        fullJobLink = `https://www.dice.com${jobLink}`;
                    }

                    // Try to find parent container for additional details
                    const card = link.closest('[data-testid="job-card"]') || link.closest('div[class*="card"]') || link.parentElement.parentElement.parentElement;
                    const allText = card ? card.textContent : link.textContent;

                    // Helper function to safely get text content from parent card
                    const getText = (selectors) => {
                        if (!card) return '';
                        for (const selector of selectors) {
                            const element = card.querySelector(selector);
                            if (element && element.textContent.trim()) {
                                return element.textContent.trim();
                            }
                        }
                        return '';
                    };

                    // Extract company name - look for company patterns in text
                    let company = '';
                    const companySelectors = ['span', 'div', 'p'];
                    if (card) {
                        for (const sel of companySelectors) {
                            const elements = Array.from(card.querySelectorAll(sel));
                            for (const el of elements) {
                                const text = el.textContent.trim();
                                // Company names are usually short and not the job title
                                if (text && text !== jobTitle && text.length > 2 && text.length < 100 &&
                                    !text.includes('ago') && !text.includes('$') && !text.includes('Remote') &&
                                    !text.includes('Easy apply')) {
                                    company = text;
                                    break;
                                }
                            }
                            if (company) break;
                        }
                    }

                    // Extract location - look for location patterns
                    let location = '';
                    const locationMatch = allText.match(/(Remote|Work from home|Hybrid|[\w\s]+,\s*[A-Z]{2}|[\w\s]+,\s*USA)/i);
                    if (locationMatch) {
                        location = locationMatch[0];
                    }

                    // Extract salary if available
                    const salaryMatch = allText.match(/\$[\d,]+(\.[\d]{2})?\s*-?\s*\$?[\d,]*(\.[\d]{2})?[\s\/]*(hour|year|yr|annually)?/i);
                    const salary = salaryMatch ? salaryMatch[0] : '';

                    // Extract job ID from link
                    const jobId = fullJobLink.split('/').pop() || '';

                    // Extract posted date - look for time patterns
                    const postedMatch = allText.match(/(\d+\s+(day|hour|week|month)s?\s+ago|Posted\s+\d+\s+\w+\s+ago)/i);
                    const postedDate = postedMatch ? postedMatch[0] : '';

                    // Extract job type (Full-time, Part-time, Contract, etc.)
                    const jobTypeMatch = allText.match(/(Full-time|Part-time|Contract|Temporary|Internship|Freelance|Permanent|C2C|W2)/i);
                    const jobType = jobTypeMatch ? jobTypeMatch[0] : '';

                    // Extract common tech skills
                    const techKeywords = ['Java', 'Python', 'JavaScript', 'React', 'Angular', 'Node', 'Spring',
                                         'Hibernate', 'AWS', 'Azure', 'Docker', 'Kubernetes', 'SQL', 'MongoDB',
                                         'TypeScript', 'Vue', 'C++', 'C#', '.NET', 'PHP', 'Ruby', 'Go', 'Rust',
                                         'Django', 'Flask', 'FastAPI', 'Express', 'REST API', 'GraphQL',
                                         'HTML', 'CSS', 'Bootstrap', 'Tailwind', 'Git', 'CI/CD', 'Agile',
                                         'Full Stack', 'Frontend', 'Backend', 'DevOps', 'Microservices',
                                         'Web Developer'];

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
                        if (index < 5) console.log(`Adding job ${index} to results`);

                        jobCards.push({
                            'Job Title': jobTitle,
                            'Company': company || 'Not specified',
                            'Location': location || 'Not specified',
                            'Salary': salary || 'Not disclosed',
                            'Experience': 'Not specified',
                            'Job Type': jobType || 'Not specified',
                            'Skills': skills || 'Not specified',
                            'Description': allText.substring(0, 500) || jobTitle,
                            'Job Link': fullJobLink || 'N/A',
                            'Posted Date': postedDate || 'Not specified',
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
            await page.screenshot({ path: 'dice_debug_screenshot.png', fullPage: true });
            console.log('Saved screenshot to dice_debug_screenshot.png');

            // Save HTML
            const html = await page.content();
            fs.writeFileSync('dice_debug_page.html', html);
            console.log('Saved HTML to dice_debug_page.html');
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

function saveToExcel(data, filename = 'dice_jobs.xlsx') {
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
            { wch: 20 }, // Salary
            { wch: 15 }, // Experience
            { wch: 15 }, // Job Type
            { wch: maxWidth }, // Skills
            { wch: maxWidth }, // Description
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
        const url = process.argv[2] || 'https://www.dice.com/jobs?filters.workplaceTypes=Remote&q=java';

        console.log('='.repeat(60));
        console.log('Dice.com Job Scraper (Puppeteer Version)');
        console.log('='.repeat(60));

        // Scrape jobs
        const jobs = await scrapeDiceJobs(url);

        if (jobs.length > 0) {
            // Generate filename with timestamp
            const timestamp = new Date().toISOString().replace(/:/g, '-').split('.')[0];
            const filename = `dice_jobs_${timestamp}.xlsx`;

            // Save to Excel
            saveToExcel(jobs, filename);

            console.log('='.repeat(60));
            console.log('Scraping completed successfully!');
            console.log(`Total jobs scraped: ${jobs.length}`);
            console.log(`Output file: ${filename}`);
            console.log('='.repeat(60));
        } else {
            console.log('\nNo jobs were scraped. Please check:');
            console.log('- dice_debug_screenshot.png (visual representation)');
            console.log('- dice_debug_page.html (page source)');
        }

    } catch (error) {
        console.error('\nScraping failed:', error.message);
        process.exit(1);
    }
}

// Run the scraper
main();
