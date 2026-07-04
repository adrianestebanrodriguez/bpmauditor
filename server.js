const express = require('express');
const path = require('path');
require('dotenv').config();

const geminiRoutes = require('./api/gemini');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

app.use(express.static(path.join(__dirname, 'public')));

app.use('/api', geminiRoutes);

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`\n  🟢  Servidor corriendo en http://localhost:${PORT}\n`);
});
