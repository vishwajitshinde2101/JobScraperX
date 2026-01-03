const puppeteer = require('puppeteer');
const xlsx = require('xlsx');
const fs = require('fs');

async function scrapeSimplyHiredJobs(url) {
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

        // Wait longer for JavaScript to execute and render content
        console.log('Waiting for JavaScript to render content (10 seconds)...');
        await new Promise(resolve => setTimeout(resolve, 10000));

        // Try multiple possible selectors with longer timeout
        const selectors = [
            'article', 'div[class*="job"]', 'li[class*="job"]',
            '[data-job-id]', '.SerpJob-jobCard', 'div[role="listitem"]'
        ];

        let found = false;
        for (const selector of selectors) {
            try {
                console.log(`Trying to find: ${selector}`);
                await page.waitForSelector(selector, { timeout: 5000 });
                console.log(`Found elements with selector: ${selector}`);
                found = true;
                break;
            } catch (e) {
                console.log(`  ${selector} not found, trying next...`);
            }
        }

        if (!found) {
            console.log('No standard job selectors found, will try generic extraction...');
        }

        // Additional wait to ensure all content is loaded
        await new Promise(resolve => setTimeout(resolve, 3000));

        // Scroll to load more jobs if lazy loading is implemented
        await autoScroll(page);

        console.log('Extracting job data...');

        // Extract job data from the page
        const jobs = await page.evaluate(() => {
            const jobCards = [];

            // Find all job links - SimplyHired uses Chakra UI and stores jobs as links
            const possibleSelectors = [
                'a[href*="/job/"]',
                'a.chakra-button',
                'a[data-mdref*="/job/"]'
            ];

            let cards = [];
            for (const selector of possibleSelectors) {
                const elements = document.querySelectorAll(selector);
                console.log(`Trying selector "${selector}": found ${elements.length} elements`);
                if (elements.length > 0) {
                    cards = Array.from(elements);
                    console.log(`Using selector: ${selector} - Found ${cards.length} job links`);
                    break;
                }
            }

            // If still no cards found, try to debug what's on the page
            if (cards.length === 0) {
                console.log('No job cards found with standard selectors.');
                console.log('Checking for any articles or list items on page...');
                const allArticles = document.querySelectorAll('article');
                const allListItems = document.querySelectorAll('li');
                const allDivs = document.querySelectorAll('div[class]');
                console.log(`Found ${allArticles.length} articles, ${allListItems.length} list items, ${allDivs.length} divs with classes`);

                // Sample some class names
                if (allDivs.length > 0) {
                    const sampleClasses = Array.from(allDivs).slice(0, 20).map(d => d.className).filter(c => c);
                    console.log('Sample class names:', sampleClasses.slice(0, 10));
                }
            }

            console.log(`Processing ${cards.length} job cards...`);

            cards.forEach((link, index) => {
                try {
                    if (index < 5) console.log(`Processing job link ${index}...`);

                    // Get job title from link text
                    const jobTitle = link.textContent.trim();

                    if (index < 5) console.log(`Job ${index} title: "${jobTitle}"`);

                    // Get job link
                    let jobLink = link.getAttribute('href') || '';
                    let fullJobLink = jobLink;
                    if (jobLink && !jobLink.startsWith('http')) {
                        fullJobLink = `https://www.simplyhired.co.in${jobLink}`;
                    }

                    // Try to find parent container for additional details
                    const parent = link.closest('div[class*="css-"]') || link.parentElement;
                    const parentText = parent ? parent.textContent : '';

                    // Helper function to safely get text content from parent
                    const getText = (selectors) => {
                        if (!parent) return '';
                        for (const selector of selectors) {
                            const element = parent.querySelector(selector);
                            if (element && element.textContent.trim()) {
                                return element.textContent.trim();
                            }
                        }
                        return '';
                    };

                    // Extract company name - look for elements near the link
                    let company = '';
                    const companySelectors = ['span', 'div', 'p'];
                    for (const sel of companySelectors) {
                        const elements = parent ? Array.from(parent.querySelectorAll(sel)) : [];
                        for (const el of elements) {
                            const text = el.textContent.trim();
                            // Company names are usually capitalized and not the job title
                            if (text && text !== jobTitle && text.length > 2 && text.length < 100 && !text.includes('ago') && !text.includes('$')) {
                                company = text;
                                break;
                            }
                        }
                        if (company) break;
                    }

                    // Extract location - look for location indicators
                    let location = '';
                    const locationMatch = parentText.match(/(Remote|Work from home|Hybrid|[\w\s]+,\s*[A-Z]{2}|[\w\s]+,\s*India)/i);
                    if (locationMatch) {
                        location = locationMatch[0];
                    }

                    // Extract salary if available
                    const salaryMatch = parentText.match(/\$[\d,]+(\.[\d]{2})?\s*-?\s*\$?[\d,]*(\.[\d]{2})?|[\d,]+\s*(per|\/)\s*(hour|year|yr)/i);
                    const salary = salaryMatch ? salaryMatch[0] : '';

                    // Extract job type
                    const jobTypeMatch = parentText.match(/(Full-time|Part-time|Contract|Temporary|Internship|Freelance|Permanent)/i);
                    const jobType = jobTypeMatch ? jobTypeMatch[0] : '';

                    // Extract common tech skills from job title and parent text
                    const techKeywords = ['Java', 'Python', 'JavaScript', 'React', 'Angular', 'Node', 'Spring',
                                         'Hibernate', 'AWS', 'Azure', 'Docker', 'Kubernetes', 'SQL', 'MongoDB',
                                         'TypeScript', 'Vue', 'C++', 'C#', '.NET', 'PHP', 'Ruby', 'Go', 'Rust',
                                         'Django', 'Flask', 'FastAPI', 'Express', 'REST API', 'GraphQL',
                                         'HTML', 'CSS', 'Bootstrap', 'Tailwind', 'Git', 'CI/CD', 'Agile',
                                         'Full Stack', 'Frontend', 'Backend', 'DevOps', 'Microservices'];

                    const foundSkills = [];
                    const searchText = jobTitle + ' ' + parentText;
                    for (const keyword of techKeywords) {
                        const escapedKeyword = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                        const regex = new RegExp(`\\b${escapedKeyword}\\b`, 'i');
                        if (regex.test(searchText) && !foundSkills.includes(keyword)) {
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
                            'Description': parentText.substring(0, 500) || jobTitle,
                            'Job Link': fullJobLink || 'N/A',
                            'Posted Date': 'Not specified',
                            'Job ID': jobLink.split('/').pop() || 'N/A'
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
            await page.screenshot({ path: 'simplyhired_debug_screenshot.png', fullPage: true });
            console.log('Saved screenshot to simplyhired_debug_screenshot.png');

            // Save HTML
            const html = await page.content();
            fs.writeFileSync('simplyhired_debug_page.html', html);
            console.log('Saved HTML to simplyhired_debug_page.html');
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

function saveToExcel(data, filename = 'simplyhired_jobs.xlsx') {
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
        const url = process.argv[2] || 'https://www.simplyhired.co.in/search?q=java+developer';

        console.log('='.repeat(60));
        console.log('SimplyHired India Job Scraper (Puppeteer Version)');
        console.log('='.repeat(60));

        // Scrape jobs
        const jobs = await scrapeSimplyHiredJobs(url);

        if (jobs.length > 0) {
            // Generate filename with timestamp
            const timestamp = new Date().toISOString().replace(/:/g, '-').split('.')[0];
            const filename = `simplyhired_jobs_${timestamp}.xlsx`;

            // Save to Excel
            saveToExcel(jobs, filename);

            console.log('='.repeat(60));
            console.log('Scraping completed successfully!');
            console.log(`Total jobs scraped: ${jobs.length}`);
            console.log(`Output file: ${filename}`);
            console.log('='.repeat(60));
        } else {
            console.log('\nNo jobs were scraped. Please check:');
            console.log('- simplyhired_debug_screenshot.png (visual representation)');
            console.log('- simplyhired_debug_page.html (page source)');
        }

    } catch (error) {
        console.error('\nScraping failed:', error.message);
        process.exit(1);
    }
}

// Run the scraper
main();
