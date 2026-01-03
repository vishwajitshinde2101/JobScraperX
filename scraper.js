const puppeteer = require('puppeteer');
const xlsx = require('xlsx');
const fs = require('fs');

async function scrapeHiristJobs(url) {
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
            await page.waitForSelector('.joblist-card-v2', { timeout: 10000 });
            console.log('Job listings found!');
        } catch (e) {
            console.log('Timeout waiting for job cards, proceeding anyway...');
        }

        // Small wait to ensure all content is loaded
        await new Promise(resolve => setTimeout(resolve, 2000));

        // Scroll to load more jobs if lazy loading is implemented
        await autoScroll(page);

        console.log('Extracting job data...');

        // Extract job data from the page
        const jobs = await page.evaluate(() => {
            const jobCards = [];

            // Find all job cards
            const cards = document.querySelectorAll('.joblist-card-v2');
            console.log(`Found ${cards.length} job cards`);

            cards.forEach((card, index) => {
                try {
                    // Get all links in the card
                    const links = card.querySelectorAll('a');
                    let jobLink = '';
                    let jobTitle = '';

                    // Find the main job title link
                    for (const link of links) {
                        const href = link.getAttribute('href') || '';
                        if (href.includes('/j/')) {
                            jobLink = href;
                            jobTitle = link.textContent.trim();
                            if (jobTitle) break;
                        }
                    }

                    // Get all text content from the card
                    const allText = card.textContent || '';

                    // Extract company name (usually after the job title)
                    const companyMatch = allText.match(/([A-Za-z\s&.]+)\s*\d+\s*-\s*\d+\s*yrs/);
                    const company = companyMatch ? companyMatch[1].trim() : '';

                    // Extract experience (pattern: X - Y yrs)
                    const expMatch = allText.match(/(\d+\s*-\s*\d+\s*yrs?)/i);
                    const experience = expMatch ? expMatch[0].trim() : '';

                    // Extract location
                    const locations = ['Bangalore', 'Mumbai', 'Delhi', 'Pune', 'Hyderabad', 'Chennai', 'Kolkata', 'Gurgaon', 'Noida', 'Remote', 'Bengaluru'];
                    let location = '';
                    for (const loc of locations) {
                        if (allText.includes(loc)) {
                            location = loc;
                            break;
                        }
                    }

                    // Handle 'Others' location
                    if (!location && allText.includes('Others')) {
                        location = 'Others';
                    }

                    // Extract posted date
                    const postedMatch = allText.match(/Posted\s+(.*?)(?:Java|Python|React|Angular|Node|$)/i);
                    const postedDate = postedMatch ? `Posted ${postedMatch[1].trim()}` : '';

                    // Extract salary/CTC if present
                    const salaryMatch = allText.match(/(\d+\s*-\s*\d+\s*(?:LPA|Lakhs|L))/i);
                    const salary = salaryMatch ? salaryMatch[0].trim() : 'Not Disclosed';

                    // Extract skills/technologies (common tech keywords)
                    const techKeywords = ['Java', 'Python', 'JavaScript', 'React', 'Angular', 'Node', 'Spring', 'Hibernate',
                                         'AWS', 'Azure', 'Docker', 'Kubernetes', 'MongoDB', 'SQL', 'MySQL', 'PostgreSQL',
                                         'Golang', 'Ruby', 'PHP', 'C++', 'C#', '.NET', 'Django', 'Flask', 'FastAPI',
                                         'TypeScript', 'Vue', 'Svelte', 'REST', 'GraphQL', 'Microservices', 'JPA',
                                         'Backend Architecture', 'Full Stack', 'Frontend', 'JDK', 'Spring Boot'];

                    const foundSkills = [];
                    for (const keyword of techKeywords) {
                        if (allText.includes(keyword) && !foundSkills.includes(keyword)) {
                            foundSkills.push(keyword);
                        }
                    }
                    const skills = foundSkills.join(', ');

                    // Extract description (limit to reasonable length)
                    const description = allText.substring(0, 300).trim();

                    // Only add if we have at least a link or some meaningful data
                    if (jobLink || foundSkills.length > 0) {
                        jobCards.push({
                            'Job Title': jobTitle || 'Not specified',
                            'Company': company || 'Not specified',
                            'Location': location || 'Not specified',
                            'Experience': experience || 'Not specified',
                            'Salary': salary,
                            'Skills': skills || 'Not specified',
                            'Description': description,
                            'Job Link': jobLink ? (jobLink.startsWith('http') ? jobLink : `https://www.hirist.tech${jobLink}`) : 'N/A',
                            'Posted Date': postedDate || 'Not specified'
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
            await page.screenshot({ path: 'debug_screenshot.png', fullPage: true });
            console.log('Saved screenshot to debug_screenshot.png');

            // Save HTML
            const html = await page.content();
            fs.writeFileSync('debug_page.html', html);
            console.log('Saved HTML to debug_page.html');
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
                const maxAttempts = 20; // Limit scroll attempts

                const timer = setInterval(() => {
                    const scrollHeight = document.body.scrollHeight;
                    window.scrollBy(0, distance);
                    totalHeight += distance;
                    scrollAttempts++;

                    if (totalHeight >= scrollHeight || scrollAttempts >= maxAttempts) {
                        clearInterval(timer);
                        resolve();
                    }
                }, 50);
            });
        });
    } catch (error) {
        console.log('Scroll interrupted, continuing with available data...');
    }
}

function saveToExcel(data, filename = 'hirist_jobs.xlsx') {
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
            { wch: 15 }, // Location
            { wch: 15 }, // Experience
            { wch: 18 }, // Salary
            { wch: maxWidth }, // Skills
            { wch: maxWidth }, // Description
            { wch: 60 }, // Job Link
            { wch: 20 }  // Posted Date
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
        const url = process.argv[2] || 'https://www.hirist.tech/k/java-jobs?ref=topnavigation';

        console.log('='.repeat(60));
        console.log('Hirist.tech Job Scraper (Puppeteer Version)');
        console.log('='.repeat(60));

        // Scrape jobs
        const jobs = await scrapeHiristJobs(url);

        if (jobs.length > 0) {
            // Generate filename with timestamp
            const timestamp = new Date().toISOString().replace(/:/g, '-').split('.')[0];
            const filename = `hirist_jobs_${timestamp}.xlsx`;

            // Save to Excel
            saveToExcel(jobs, filename);

            console.log('='.repeat(60));
            console.log('Scraping completed successfully!');
            console.log(`Total jobs scraped: ${jobs.length}`);
            console.log(`Output file: ${filename}`);
            console.log('='.repeat(60));
        } else {
            console.log('\nNo jobs were scraped. Please check:');
            console.log('- debug_screenshot.png (visual representation)');
            console.log('- debug_page.html (page source)');
        }

    } catch (error) {
        console.error('\nScraping failed:', error.message);
        process.exit(1);
    }
}

// Run the scraper
main();
