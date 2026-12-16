export default async () => {
	app.get('/api/v1/chats', async (req, res) => {
		try {
			const ids = await db.get("chats", "all") || [];
			const chats = await Promise.all(ids.map(id => db.get("chats", id)));
			res.json({ success: true, data: chats });
		} catch (error) {
			console.error(error);
			res.status(500).json({ success: false, message: `Failed to retrieve chats: ${error.message}` });
		}
	});

	app.get('/api/v1/chats/:id', async (req, res) => {
		try {
			const id = req.params.id;
			if (!id) {
				return res.status(400).json({ success: false, message: 'Chat ID is required' });
			}
			const chat = await db.get("chats", id) || [];
			res.json({ success: true, data: chat });
		} catch (error) {
			console.error(error);
			res.status(500).json({ success: false, message: `Failed to retrieve chat: ${error.message}` });
		}
	});

	app.post('/api/v1/chats', async (req, res) => {
		try {
			const chats = await db.get("chats", "all") || [];
			const now = Date.now();
			const chat = {
				id: `chat_${now}`,
				user: req.session?.identifier || '0',
				name: req.body.name || `Chat ${chats.length + 1}`,
				time: {
					created: now,
					accessed: now,
					modified: now
				},
				messages: [],
				sources: []
			};
			chats.push(chat.id);
			await db.set("chats", chat.id, chat);
			await db.set("chats", "all", chats);
			res.json({ success: true, data: chat });
		} catch (error) {
			console.error(error);
			res.status(500).json({ success: false, message: `Failed to create chat: ${error.message}` });
		}
	});
}