const express = require('express');
const helmet  = require('helmet');
const cors    = require('cors');
const morgan  = require('morgan');
const rateLimit = require('express-rate-limit');

const { limpiarTokensExpirados } = require('./database');
const authRoutes           = require('./routes/auth');
const productosRoutes  = require('./routes/productos');
const ventasRoutes     = require('./routes/ventas');
const mensajesRoutes   = require('./routes/mensajes');

const app  = express();
const PORT = process.env.PORT || 3001;

const cspConnectSrc = ["'self'", "http://localhost:5173"];
if (process.env.FRONTEND_URL) {
  cspConnectSrc.push(process.env.FRONTEND_URL.replace(/\/$/, ''));
}
if (process.env.SUPABASE_URL) {
  cspConnectSrc.push(process.env.SUPABASE_URL);
}

app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", "data:", "https:"],
      connectSrc: cspConnectSrc,
    }
  }
}));

const FRONTEND_ORIGIN_REGEX = /^http:\/\/localhost(:\d+)?$/;

app.use(cors({
  origin: (origin, callback) => {
    if (!origin) {
      return callback(null, true);
    }
    if (FRONTEND_ORIGIN_REGEX.test(origin)) {
      return callback(null, true);
    }
    const frontendUrl = process.env.FRONTEND_URL;
    if (frontendUrl) {
      const sanitizedFrontend = frontendUrl.replace(/\/$/, '');
      if (origin === sanitizedFrontend) {
        return callback(null, true);
      }
    }
    callback(new Error(`CORS bloqueado: origen no permitido → ${origin}`));
  },
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  credentials: true
}));

const limiterGeneral = rateLimit({
  windowMs: 15 * 60 * 1000, 
  max: process.env.NODE_ENV === 'production' ? 100 : 99999, 
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Demasiadas solicitudes. Intente más tarde.' }
});



const limiterLogin = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: process.env.NODE_ENV === 'production' ? 5 : 99999,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'Demasiados intentos de inicio de sesión. Inténtalo en 15 minutos.',
    code: 'RATE_LIMIT_LOGIN'
  },
  skipSuccessfulRequests: true 
});

app.use(limiterGeneral);
app.use('/api/auth/login', limiterLogin);




app.use(express.json({ limit: '10mb' }));      
app.use(express.urlencoded({ extended: false, limit: '10mb' }));





morgan.token('real-ip', (req) => req.headers['x-forwarded-for'] || req.ip);
app.use(morgan(':date[iso] :real-ip :method :url :status :response-time ms'));




app.use('/api/auth', authRoutes);
app.use('/api/productos', productosRoutes);
app.use('/api/publicaciones', productosRoutes); 
app.use('/api/ventas', ventasRoutes);
app.use('/api/mensajes', mensajesRoutes);




app.get('/api/health', (req, res) => {
  res.json({
    estado: 'OK',
    timestamp: new Date().toISOString(),
    servicio: 'GamerZone API v1.0'
  });
});




app.use('*', (req, res) => {
  res.status(404).json({ error: 'Ruta no encontrada.' });
});





app.use((err, req, res, next) => {
  
  console.error('[Error]', err.stack || err.message);
  
  if (err.message && err.message.startsWith('CORS')) {
    return res.status(403).json({ error: 'Acceso no permitido.' });
  }

  res.status(500).json({ error: 'Error interno del servidor.' });
});




function iniciarServidor() {
  
  limpiarTokensExpirados().then(tokensLimpiados => {
    if (tokensLimpiados > 0) {
      console.log(`[Server] ${tokensLimpiados} tokens expirados limpiados.`);
    }
  }).catch(err => {
    console.error('[Server] Error al limpiar tokens al iniciar:', err.message);
  });

  
  setInterval(() => {
    limpiarTokensExpirados().catch(err => {
      console.error('[Server] Error en limpieza periódica de tokens:', err.message);
    });
  }, 60 * 60 * 1000);

  app.listen(PORT, () => {
    console.log('');
    console.log('╔══════════════════════════════════════════╗');
    console.log('║      GamerZone API — Backend Seguro      ║');
    console.log('╠══════════════════════════════════════════╣');
    console.log(`║  Puerto:     http://localhost:${PORT}         ║`);
    console.log('║  Seguridad: Helmet + CORS + Rate Limit   ║');
    console.log('║  Auth:      JWT (2h exp) + bcrypt(12r)   ║');
    console.log('║  BD:        Supabase (PostgreSQL)        ║');
    console.log('╚══════════════════════════════════════════╝');
    console.log('');
  });
}

iniciarServidor();

module.exports = app;
