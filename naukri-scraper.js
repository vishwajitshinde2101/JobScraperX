const puppeteer = require('puppeteer');
const xlsx = require('xlsx');
const fs = require('fs');

// Function to detect total number of pages available
async function detectTotalPages(page) {
    try {
        const totalPages = await page.evaluate(() => {
            // Method 1: Look for pagination with page numbers
            const allLinks = Array.from(document.querySelectorAll('a'));

            // Find all numeric page links
            const pageNumbers = allLinks
                .map(link => {
                    const href = link.getAttribute('href') || '';
                    const text = link.textContent.trim();

                    // Check href for page numbers (e.g., -2, -3, etc.)
                    const hrefMatch = href.match(/-(\d+)$/);
                    if (hrefMatch) return parseInt(hrefMatch[1]);

                    // Check text content for numeric pagination
                    if (/^\d+$/.test(text)) return parseInt(text);

                    return null;
                })
                .filter(num => num !== null);

            if (pageNumbers.length > 0) {
                const maxPage = Math.max(...pageNumbers);
                console.log(`Found pagination with max page: ${maxPage}`);
                return maxPage;
            }

            // Method 2: Look for "Last" or similar buttons
            const lastButton = allLinks.find(link => {
                const text = link.textContent.trim().toLowerCase();
                return text === 'last' || text === 'end';
            });

            if (lastButton) {
                const href = lastButton.getAttribute('href') || '';
                const match = href.match(/-(\d+)$/);
                if (match) {
                    const lastPage = parseInt(match[1]);
                    console.log(`Found "Last" button pointing to page: ${lastPage}`);
                    return lastPage;
                }
            }

            // Method 3: Look for pagination text like "Page 1 of 50"
            const pageText = document.body.textContent;
            const pageOfMatch = pageText.match(/page\s+\d+\s+of\s+(\d+)/i);
            if (pageOfMatch) {
                const total = parseInt(pageOfMatch[1]);
                console.log(`Found "Page X of Y" text with total: ${total}`);
                return total;
            }

            console.log('Could not detect total pages, will scrape until no more pages found');
            return null;
        });

        return totalPages;
    } catch (error) {
        console.log('Error detecting total pages:', error.message);
        return null;
    }
}

async function scrapeNaukriJobs(url, maxPages = null) {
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

        let allJobs = [];
        let currentPage = 1;
        let hasNextPage = true;
        let totalPagesDetected = null;

        // Navigate to first page to detect total pages
        console.log('\nNavigating to first page to detect total pages...');
        await page.goto(url, {
            waitUntil: 'networkidle2',
            timeout: 60000
        });

        // Wait for page to load
        try {
            await page.waitForSelector('.srp-jobtuple-wrapper, .jobTuple, article', { timeout: 15000 });
        } catch (e) {
            console.log('Timeout waiting for job cards...');
        }
        await new Promise(resolve => setTimeout(resolve, 2000));

        // Detect total pages if maxPages not specified
        if (maxPages === null) {
            console.log('Detecting total number of pages...');
            totalPagesDetected = await detectTotalPages(page);
            if (totalPagesDetected) {
                maxPages = totalPagesDetected;
                console.log(`✓ Detected ${totalPagesDetected} total pages. Will scrape all pages.`);
            } else {
                maxPages = 999; // Set high number to scrape until no more pages
                console.log('✓ Could not detect total pages. Will scrape until no more pages found.');
            }
        } else {
            console.log(`Max pages limit set to: ${maxPages}`);
        }

        while (hasNextPage && currentPage <= maxPages) {
            console.log(`\n${'='.repeat(60)}`);
            if (totalPagesDetected) {
                console.log(`Scraping page ${currentPage} of ${totalPagesDetected}...`);
            } else {
                console.log(`Scraping page ${currentPage}...`);
            }
            console.log('='.repeat(60));

            // Navigate to the page (skip first page as we already loaded it)
            if (currentPage > 1) {
                console.log('Navigating to:', url);
                await page.goto(url, {
                    waitUntil: 'networkidle2',
                    timeout: 60000
                });

                console.log('Page loaded. Waiting for job listings to appear...');

                // Wait for job listings to load
                try {
                    await page.waitForSelector('.srp-jobtuple-wrapper, .jobTuple, article', { timeout: 15000 });
                    console.log('Job listings found!');
                } catch (e) {
                    console.log('Timeout waiting for job cards, proceeding anyway...');
                }

                // Small wait to ensure all content is loaded
                await new Promise(resolve => setTimeout(resolve, 3000));
            }

            // Scroll to load more jobs if lazy loading is implemented
            await autoScroll(page);

            console.log('Extracting job data from current page...');

            // Extract job data from the page
            const jobs = await page.evaluate(() => {
                const jobCards = [];

                // Find all job cards - Naukri uses various selectors
                const possibleSelectors = [
                    '.srp-jobtuple-wrapper',
                    '.jobTuple',
                    'article[data-job-id]',
                    'div[class*="tuple"]'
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
                            '.title',
                            '.jobTuple-title',
                            'a.title',
                            '[class*="title"]',
                            'h2',
                            'h3'
                        ]);

                        if (index < 3) console.log(`Card ${index} job title: "${jobTitle}"`);

                        // Extract company name
                        const company = getText([
                            '.compName',
                            '.comp-name',
                            '[class*="comp"]',
                            'a.comp-name'
                        ]);

                        // Extract location
                        const location = getText([
                            '.location',
                            '.locWdth',
                            '[class*="location"]',
                            'span.location'
                        ]);

                        // Extract experience
                        const experience = getText([
                            '.expwdth',
                            '.experience',
                            '[class*="experience"]',
                            'span.expwdth'
                        ]);

                        // Extract salary if available
                        const salary = getText([
                            '.salary',
                            '.sal',
                            '[class*="salary"]',
                            'span.salary'
                        ]);

                        // Extract job description/snippet
                        const description = getText([
                            '.job-description',
                            '.desc',
                            '[class*="description"]',
                            '.job-snippet'
                        ]);

                        // Extract job link
                        let jobLink = getLink([
                            'a.title',
                            'a[href*="job-listings"]',
                            'a[href*="/job/"]',
                            'h2 a',
                            'h3 a',
                            'a'
                        ]);

                        // Get job ID from data attribute
                        const jobId = card.getAttribute('data-job-id') ||
                                     card.getAttribute('data-id') || '';

                        // Create full job link
                        let fullJobLink = jobLink;
                        if (jobLink && !jobLink.startsWith('http')) {
                            fullJobLink = `https://www.naukri.com${jobLink}`;
                        }

                        // Extract posted date
                        const postedDate = getText([
                            '.posted-date',
                            '.date',
                            '[class*="posted"]',
                            'span.date',
                            '.postedDate'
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

            console.log(`Found ${jobs.length} jobs on page ${currentPage}`);
            allJobs = allJobs.concat(jobs);
            console.log(`Total jobs collected so far: ${allJobs.length}`);

            if (jobs.length === 0 && currentPage === 1) {
                console.log('\nNo jobs found on first page. Saving page screenshot and HTML for debugging...');

                // Save screenshot
                await page.screenshot({ path: 'naukri_debug_screenshot.png', fullPage: true });
                console.log('Saved screenshot to naukri_debug_screenshot.png');

                // Save HTML
                const html = await page.content();
                fs.writeFileSync('naukri_debug_page.html', html);
                console.log('Saved HTML to naukri_debug_page.html');
                break;
            }

            // Check for next page button and click it
            console.log('Checking for next page...');
            hasNextPage = await page.evaluate(() => {
                // Try to find the next page button - Naukri specific
                // Look for "Next" button by text content (Naukri uses /java-developer-jobs-2 format)
                const allLinks = Array.from(document.querySelectorAll('a'));
                const nextButton = allLinks.find(link => {
                    const text = link.textContent.trim().toLowerCase();
                    const isDisabled = link.hasAttribute('disabled') || link.classList.contains('disabled');
                    return text === 'next' && !isDisabled;
                });

                if (nextButton) {
                    console.log('Found "Next" button');
                    return true;
                }

                // Also check for numbered pagination links
                const currentPath = window.location.pathname;
                const currentPageMatch = currentPath.match(/-(\d+)$/);
                const currentPageNum = currentPageMatch ? parseInt(currentPageMatch[1]) : 1;

                // Look for next page number link
                const nextPageNum = currentPageNum + 1;
                const nextPageLink = allLinks.find(link => {
                    const href = link.getAttribute('href') || '';
                    return href.endsWith(`-${nextPageNum}`) || href.includes(`-${nextPageNum}?`);
                });

                if (nextPageLink) {
                    console.log(`Found next page link for page ${nextPageNum}`);
                    return true;
                }

                console.log('No next page button found');
                return false;
            });

            if (hasNextPage && currentPage < maxPages) {
                // Click next page button or modify URL
                try {
                    // Try to click next button
                    const clicked = await page.evaluate(() => {
                        // Find "Next" button by text content
                        const allLinks = Array.from(document.querySelectorAll('a'));
                        const nextButton = allLinks.find(link => {
                            const text = link.textContent.trim().toLowerCase();
                            const isDisabled = link.hasAttribute('disabled') || link.classList.contains('disabled');
                            return text === 'next' && !isDisabled;
                        });

                        if (nextButton) {
                            nextButton.click();
                            return true;
                        }

                        // Try numbered pagination
                        const currentPath = window.location.pathname;
                        const currentPageMatch = currentPath.match(/-(\d+)$/);
                        const currentPageNum = currentPageMatch ? parseInt(currentPageMatch[1]) : 1;
                        const nextPageNum = currentPageNum + 1;

                        const nextPageLink = allLinks.find(link => {
                            const href = link.getAttribute('href') || '';
                            return href.endsWith(`-${nextPageNum}`) || href.includes(`-${nextPageNum}?`);
                        });

                        if (nextPageLink) {
                            nextPageLink.click();
                            return true;
                        }

                        return false;
                    });

                    if (!clicked) {
                        // If clicking didn't work, try modifying URL
                        console.log('Button click failed, trying URL modification...');
                        const currentUrl = new URL(url);

                        // Handle different URL patterns for Naukri pagination
                        if (currentUrl.searchParams.has('page')) {
                            currentUrl.searchParams.set('page', (currentPage + 1).toString());
                        } else if (url.includes('-page-')) {
                            url = url.replace(/-page-\d+/, `-page-${currentPage + 1}`);
                        } else {
                            // Add page parameter
                            const separator = url.includes('?') ? '&' : '?';
                            url = `${url}${separator}page=${currentPage + 1}`;
                        }

                        if (currentUrl.searchParams.has('page')) {
                            url = currentUrl.toString();
                        }
                    } else {
                        console.log('Clicked next page button, waiting for navigation...');
                        await page.waitForNavigation({ waitUntil: 'networkidle2', timeout: 30000 });
                        url = page.url(); // Update URL to current page
                    }

                    currentPage++;
                    await new Promise(resolve => setTimeout(resolve, 2000)); // Wait before next page
                } catch (error) {
                    console.log('Error navigating to next page:', error.message);
                    hasNextPage = false;
                }
            } else {
                if (!hasNextPage) {
                    console.log('\nNo more pages available.');
                } else if (currentPage >= maxPages) {
                    console.log(`\nReached maximum page limit (${maxPages} pages).`);
                }
                hasNextPage = false;
            }
        }

        await browser.close();

        console.log(`\n${'='.repeat(60)}`);
        console.log(`Total jobs scraped from all pages: ${allJobs.length}`);
        console.log('='.repeat(60));

        return allJobs;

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

function saveToExcel(data, filename = 'naukri_jobs.xlsx') {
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
        // Get URL and max pages from command line arguments or use defaults
        const url = process.argv[2] || 'https://www.naukri.com/java-full-stack-developer-jobs';
        const maxPages = process.argv[3] ? parseInt(process.argv[3]) : null;

        console.log('='.repeat(60));
        console.log('Naukri.com Job Scraper (Puppeteer Version)');
        console.log('Dynamic Multi-Page Support Enabled');
        console.log('='.repeat(60));
        console.log(`URL: ${url}`);
        if (maxPages) {
            console.log(`Max pages limit: ${maxPages}`);
        } else {
            console.log(`Max pages: ALL (will detect automatically)`);
        }
        console.log('='.repeat(60));

        // Scrape jobs
        const jobs = await scrapeNaukriJobs(url, maxPages);

        if (jobs.length > 0) {
            // Generate filename with timestamp
            const timestamp = new Date().toISOString().replace(/:/g, '-').split('.')[0];
            const filename = `naukri_jobs_${timestamp}.xlsx`;

            // Save to Excel
            saveToExcel(jobs, filename);

            console.log('='.repeat(60));
            console.log('Scraping completed successfully!');
            console.log(`Total jobs scraped: ${jobs.length}`);
            console.log(`Pages scraped: ${Math.min(maxPages, Math.ceil(jobs.length / 20))}`);
            console.log(`Output file: ${filename}`);
            console.log('='.repeat(60));
        } else {
            console.log('\nNo jobs were scraped. Please check:');
            console.log('- naukri_debug_screenshot.png (visual representation)');
            console.log('- naukri_debug_page.html (page source)');
        }

    } catch (error) {
        console.error('\nScraping failed:', error.message);
        process.exit(1);
    }
}

// Run the scraper
main();
