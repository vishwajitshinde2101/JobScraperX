const puppeteer = require('puppeteer');
const xlsx = require('xlsx');
const fs = require('fs');

async function scrapeZipRecruiterJobs(url) {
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
            await page.waitForSelector('.job_result, article, [data-job-id]', { timeout: 15000 });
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

            // Find all job cards - ZipRecruiter uses various selectors
            const possibleSelectors = [
                '.job_result',
                'article.job_result',
                '[data-job-id]',
                'div[class*="job"]',
                '.job-card'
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
                        '.job_title',
                        'h2 a',
                        'h3 a',
                        '.title',
                        '[class*="title"]',
                        'a.job-title'
                    ]);

                    if (index < 3) console.log(`Card ${index} job title: "${jobTitle}"`);

                    // Extract company name
                    const company = getText([
                        '.hiring_company',
                        '.company',
                        '[class*="company"]',
                        'a.company-name'
                    ]);

                    // Extract location
                    const location = getText([
                        '.location',
                        '.job_location',
                        '[class*="location"]',
                        'span.location'
                    ]);

                    // Extract experience
                    const experience = getText([
                        '.experience',
                        '[class*="experience"]',
                        'span.experience'
                    ]);

                    // Extract salary if available
                    const salary = getText([
                        '.salary',
                        '.compensation',
                        '[class*="salary"]',
                        'span.salary'
                    ]);

                    // Extract job description/snippet
                    const description = getText([
                        '.job_snippet',
                        '.snippet',
                        '.description',
                        '[class*="snippet"]'
                    ]);

                    // Extract job link
                    let jobLink = getLink([
                        'a.job_title',
                        '.job_title a',
                        'h2 a',
                        'h3 a',
                        'a[href*="/job/"]',
                        'a'
                    ]);

                    // Get job ID from data attribute
                    const jobId = card.getAttribute('data-job-id') ||
                                 card.getAttribute('id') || '';

                    // Create full job link
                    let fullJobLink = jobLink;
                    if (jobLink && !jobLink.startsWith('http')) {
                        fullJobLink = `https://www.ziprecruiter.in${jobLink}`;
                    }

                    // Extract posted date
                    const postedDate = getText([
                        '.posted_time',
                        '.time',
                        '[class*="posted"]',
                        'span.date',
                        '.posted-date'
                    ]);

                    // Extract job type (Full-time, Part-time, Contract, etc.)
                    const jobTypeMatch = allText.match(/(Full-time|Part-time|Contract|Temporary|Internship|Freelance|Permanent)/i);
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
                        if (index < 3) console.log(`Adding card ${index} to results`);

                        jobCards.push({
                            'Job Title': jobTitle,
                            'Company': company || 'Not specified',
                            'Location': location || 'Not specified',
                            'Salary': salary || 'Not disclosed',
                            'Experience': experience || 'Not specified',
                            'Job Type': jobType || 'Not specified',
                            'Skills': skills || 'Not specified',
                            'Description': (description || allText.substring(0, 300)).substring(0, 500),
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
            await page.screenshot({ path: 'ziprecruiter_debug_screenshot.png', fullPage: true });
            console.log('Saved screenshot to ziprecruiter_debug_screenshot.png');

            // Save HTML
            const html = await page.content();
            fs.writeFileSync('ziprecruiter_debug_page.html', html);
            console.log('Saved HTML to ziprecruiter_debug_page.html');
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

function saveToExcel(data, filename = 'ziprecruiter_jobs.xlsx') {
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
        const url = process.argv[2] || 'https://www.ziprecruiter.in/jobs/search?q=java+developer';

        console.log('='.repeat(60));
        console.log('ZipRecruiter India Job Scraper (Puppeteer Version)');
        console.log('='.repeat(60));

        // Scrape jobs
        const jobs = await scrapeZipRecruiterJobs(url);

        if (jobs.length > 0) {
            // Generate filename with timestamp
            const timestamp = new Date().toISOString().replace(/:/g, '-').split('.')[0];
            const filename = `ziprecruiter_jobs_${timestamp}.xlsx`;

            // Save to Excel
            saveToExcel(jobs, filename);

            console.log('='.repeat(60));
            console.log('Scraping completed successfully!');
            console.log(`Total jobs scraped: ${jobs.length}`);
            console.log(`Output file: ${filename}`);
            console.log('='.repeat(60));
        } else {
            console.log('\nNo jobs were scraped. Please check:');
            console.log('- ziprecruiter_debug_screenshot.png (visual representation)');
            console.log('- ziprecruiter_debug_page.html (page source)');
        }

    } catch (error) {
        console.error('\nScraping failed:', error.message);
        process.exit(1);
    }
}

// Run the scraper
main();
