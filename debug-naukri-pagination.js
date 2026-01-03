const puppeteer = require('puppeteer');

async function debugPagination() {
    const browser = await puppeteer.launch({
        headless: 'new',
        args: ['--no-sandbox', '--disable-setuid-sandbox']
    });

    const page = await browser.newPage();
    await page.setViewport({ width: 1920, height: 1080 });
    await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36');

    console.log('Navigating to Naukri...');
    await page.goto('https://www.naukri.com/java-developer-jobs', {
        waitUntil: 'networkidle2',
        timeout: 60000
    });

    await new Promise(resolve => setTimeout(resolve, 5000));

    // Scroll to bottom where pagination usually is
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await new Promise(resolve => setTimeout(resolve, 2000));

    console.log('\n=== Debugging Pagination Elements ===\n');

    const paginationInfo = await page.evaluate(() => {
        const results = {
            allLinks: [],
            pageLinks: [],
            nextButtons: [],
            paginationContainers: []
        };

        // Find all links
        const allLinks = Array.from(document.querySelectorAll('a'));
        results.allLinks = allLinks.slice(0, 10).map(a => ({
            text: a.textContent.trim().substring(0, 50),
            href: a.getAttribute('href')?.substring(0, 100),
            classes: a.className
        }));

        // Find links with 'page' in href
        const pageLinks = allLinks.filter(a => a.href && a.href.includes('page'));
        results.pageLinks = pageLinks.map(a => ({
            text: a.textContent.trim(),
            href: a.getAttribute('href'),
            classes: a.className,
            ariaLabel: a.getAttribute('aria-label')
        }));

        // Find elements with 'next' in text content
        results.nextButtons = allLinks
            .filter(a => a.textContent.toLowerCase().includes('next'))
            .map(a => ({
                text: a.textContent.trim(),
                href: a.getAttribute('href'),
                classes: a.className
            }));

        // Find pagination containers
        const possibleContainers = [
            ...document.querySelectorAll('[class*="pagination"]'),
            ...document.querySelectorAll('[class*="paging"]'),
            ...document.querySelectorAll('[class*="page"]')
        ];
        results.paginationContainers = possibleContainers.slice(0, 5).map(el => ({
            tag: el.tagName,
            classes: el.className,
            html: el.innerHTML.substring(0, 200)
        }));

        return results;
    });

    console.log('1. Sample of all links (first 10):');
    console.log(JSON.stringify(paginationInfo.allLinks, null, 2));

    console.log('\n2. Links with "page" in href:');
    console.log(JSON.stringify(paginationInfo.pageLinks, null, 2));

    console.log('\n3. Links with "next" in text:');
    console.log(JSON.stringify(paginationInfo.nextButtons, null, 2));

    console.log('\n4. Pagination containers:');
    console.log(JSON.stringify(paginationInfo.paginationContainers, null, 2));

    // Save screenshot
    await page.screenshot({ path: 'naukri_pagination_debug.png', fullPage: true });
    console.log('\n✓ Screenshot saved to naukri_pagination_debug.png');

    await browser.close();
}

debugPagination().catch(console.error);
