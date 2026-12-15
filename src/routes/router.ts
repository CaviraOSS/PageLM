import path from 'path';
export default async () => {
    const fs = utils.fs;
    app.use(async (req, res, next) => {
        if (req.method !== "GET") return next();
        try {
            if (req.path.startsWith('/api/')) return next();
            if (req.path.startsWith('/assets/')) return next();
            if (req.path.startsWith('/chats/')) return next();
            if (req.path.startsWith('/tasks/')) return next();
            if (app.routes.some(route => route.path === req.path)) return next();

            const indexExists = fs.existsSync('./public/index.html');
            if (!indexExists) {
                res.writeHead(404, { 'Content-Type': 'text/plain' });
                return res.end('404 Not Found: page not found');
            }

            res.writeHead(200, { 'Content-Type': 'text/html' });
            return res.end(fs.readFileSync('./public/index.html', 'utf-8'));
        } catch (error) {
            console.error(error);
            res.writeHead(500, { 'Content-Type': 'text/plain' });
            res.end(`500 Internal Server Error: ${error.message}`);
        }
    });

    try {
        if (fs.existsSync('./build')) build();
    } catch (error) {}
    function build() {
        try {
            fs.listAllFiles('./build').forEach((file) => {
                const destPath = file.replace('./build', './public');

                if (file.includes('assets')) return;

                const destDir = path.dirname(destPath);

                if (!fs.existsSync(destDir)) fs.mkdirSync(destDir, { recursive: true });
                if (fs.existsSync(destPath)) fs.unlinkSync(destPath);

                try {
                    fs.renameSync(file, destPath);
                } catch (error) {
                    fs.copyFileSync(file, destPath);
                    fs.unlinkSync(file);
                }
            });

            if (fs.existsSync('./build')) fs.rmdirSync('./build', { recursive: true });
            console.log('Processed build files.');
        } catch (error) {
            console.error('Error processing build files:', error);
            console.log('Failed to process build files.');
        }
    }
};
