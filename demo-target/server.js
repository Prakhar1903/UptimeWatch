import express from 'express';

const app = express();
app.get('/health', (req, res) => res.json({ ok: true, service: 'uptimewatch-demo-target' }));
app.listen(4001, '127.0.0.1', () => console.log('Demo target ready at http://127.0.0.1:4001/health'));
