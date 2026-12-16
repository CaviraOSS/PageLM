import fs from 'fs';

/* TODO: Encrypt the keys. */

export default async () => {
	app.get('/api/v1/providers', async (req, res) => {
		try {
			const providers = fs.readdirSync('./src/providers');
			const metas = await Promise.all(providers.map(async (provider) => {
				const metaPath = `./src/providers/${provider}/meta.json`;
				if (fs.existsSync(metaPath)) {
					const meta = JSON.parse(fs.readFileSync(metaPath, 'utf-8'));
					return { provider, meta };
				}
				return { provider, meta: null };
			}));
			const final = metas.filter(m => m.meta !== null);
			res.json({ success: true, data: final });
		} catch (error) {
			console.error(error);
			res.status(500).json({ success: false, message: `Failed to retrieve keys: ${error.message}` });
		}
	});

	app.get('/api/v1/keys', async (req, res) => {
		try {
			const ids = await db.get("keys", "all") || [];
			const keys = await Promise.all(ids.map(id => db.get("keys", id)));
			res.json({ success: true, data: keys });
		} catch (error) {
			console.error(error);
			res.status(500).json({ success: false, message: `Failed to retrieve keys: ${error.message}` });
		}
	});

	app.get('/api/v1/keys/:id', async (req, res) => {
		try {
			const id = req.params.id;
			if (!id) {
				return res.status(400).json({ success: false, message: 'Key ID is required' });
			}
			const key = await db.get("keys", id) || [];
			res.json({ success: true, data: key });
		} catch (error) {
			console.error(error);
			res.status(500).json({ success: false, message: `Failed to retrieve key: ${error.message}` });
		}
	});
}