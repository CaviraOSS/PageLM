import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import server from './modules/server/index.ts';
import database from './modules/db/database.ts';
import utils from './utils/index.ts';
/* import flashcards from './modules/flashcards.ts';
import quiz_routes from './modules/quiz_routes.ts';
import chat_routes from './modules/chat_routes.ts';
import planner from './modules/planner.ts'; */

if (!fs.existsSync('.env') && fs.existsSync('.env.example')) {
    fs.copyFileSync('.env.example', '.env');
    console.log('Created .env file from .env.example');
}

if (typeof Bun === 'undefined') process?.loadEnvFile?.('.env');

global.utils = utils;

main();
async function main() {
    try {
        const HTTP_PORT = parseInt(process?.env?.APP_PORT, 10) || 80;
        const ssl = resolveSSL();

        const app = server({
            cors: { enabled: true, origin: process?.env?.APP_CORS_ORIGIN || '*' },
            ...(ssl.enabled ? { ssl: ssl.options } : {})
        });
        global.app = app;
        global.db = database;

        app.use(app.static('/', './public'));
        app.use(app.sessions);
        
        await db.load({ path: './storage/database' });

        /* flashcards(app);
        quiz_routes(app);
        chat_routes(app);
        planner(app); */

        const routes = utils.fs.listAllFiles('./src/routes').filter(f => f.endsWith('.ts') || f.endsWith('.js'));
        await Promise.all(routes.map(f => import(pathToFileURL(f).href).then(m => m.default?.())));

        let isTerminating = false;
        const shutdown = (signal?: string) => {
            if (isTerminating) return;
            isTerminating = true;
            console.log('Shutting down...');
            try { db?.flush?.(); } catch {}
            if (signal) process.exit(0);
        };

        process.on('SIGINT', () => shutdown('SIGINT'));
        process.on('SIGTERM', () => shutdown('SIGTERM'));
        process.on('exit', () => shutdown());

        const target = ssl.enabled ? { http: HTTP_PORT, https: ssl.port } : HTTP_PORT;
        app.listen(target, (err) => {
            if (err) {
                console.error('Startup listen error:', err);
                process.exit(1);
            }
            console.log(`Server listening at http://localhost:${HTTP_PORT}`);
            if (ssl.enabled) console.log(`Secure server listening at https://localhost:${ssl.port}`);
        });
    } catch (err) {
        console.error('Fatal initialization error:', err);
        process.exit(1);
    }
}

function resolveSSL() {
    if (process.env.SSL_ENABLED !== 'true') return { enabled: false, port: null, options: null };
    const { SSL_KEY_PATH: key, SSL_CERT_PATH: cert, SSL_PORT } = process.env;
    return {
        enabled: true,
        port: parseInt(SSL_PORT, 10) || 443,
        options: {
            key: key && fs.existsSync(key) ? fs.readFileSync(key) : null,
            cert: cert && fs.existsSync(cert) ? fs.readFileSync(cert) : null
        }
    };
}
