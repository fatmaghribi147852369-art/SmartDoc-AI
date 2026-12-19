const express = require('express')
const cors = require('cors')
const multer = require('multer')
const axios = require('axios')

const app = express()
const ai = axios.create({ baseURL: 'http://127.0.0.1:8000', timeout: 900000 })
const upload = multer({storage: multer.memoryStorage(), limits: {fileSize: 20*1024*1024, files: 1}})
app.use(cors({origin: ['http://localhost:5173', 'http://127.0.0.1:5173']}))
app.use(express.json())
app.get(['/','/api/health'], (_, res) =>
  res.json({status:'success', message:'SmartDoc AI Backend is running'}))

app.post('/api/analyze', upload.single('file'), async (req, res, next) => {
  try {
    if (!req.file) return res.status(400).json({error:'Fichier manquant.'})
    const language = req.body.language || 'auto'
    if (!['fr','en','ar','auto'].includes(language))
      return res.status(400).json({error:'Langue invalide.'})
    const form = new FormData()
    form.append('language', language)
    form.append('file', new Blob([req.file.buffer], {type:req.file.mimetype}), req.file.originalname)
    const response = await ai.post('/analyze', form)
    res.json(response.data)
  } catch (error) { next(error) }
})

app.post('/api/chat', async (req, res, next) => {
  try {
    const response = await ai.post('/chat', req.body)
    res.json(response.data)
  } catch (error) { next(error) }
})

app.use((error, req, res, next) => {
  if (res.headersSent) return next(error)
  if (error.code === 'LIMIT_FILE_SIZE') return res.status(413).json({error:'20 Mo maximum.'})
  if (error instanceof multer.MulterError) return res.status(400).json({error:'Envoi du fichier invalide.'})
  if (error.code === 'ECONNABORTED') return res.status(504).json({error:'Délai dépassé. Essayez un extrait plus court.'})
  if (error.code === 'ECONNREFUSED') return res.status(503).json({error:'Vérifiez FastAPI sur le port 8000.'})
  res.status(error.response?.status || error.status || 500)
    .json({error:error.response?.data?.detail || 'Impossible de traiter cette demande.'})
})
app.listen(5000,'127.0.0.1', () => console.log('SmartDoc AI — http://localhost:5000/api/health'))
