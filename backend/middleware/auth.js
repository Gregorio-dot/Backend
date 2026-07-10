const jwt = require('jsonwebtoken');
const { supabase } = require('../database');

const JWT_SECRET = process.env.JWT_SECRET || 'gamerzone_dev_secret_cambiar_en_produccion_2026!';


async function requireAuth(req, res, next) {
  const authHeader = req.headers['authorization'];

  
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      error: 'Acceso no autorizado. Se requiere autenticación.'
    });
  }

  const token = authHeader.split(' ')[1];

  
  let payload;
  try {
    payload = jwt.verify(token, JWT_SECRET);
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return res.status(401).json({
        error: 'La sesión ha expirado. Por favor inicia sesión nuevamente.',
        code: 'TOKEN_EXPIRED'
      });
    }
    
    return res.status(401).json({
      error: 'Acceso no autorizado.',
      code: 'TOKEN_INVALID'
    });
  }

  
  try {
    const { data: invalidado, error: dbErr } = await supabase
      .from('tokens_invalidados')
      .select('jti')
      .eq('jti', payload.jti)
      .maybeSingle();

    if (dbErr) {
      throw dbErr;
    }

    if (invalidado) {
      return res.status(401).json({
        error: 'Acceso no autorizado.',
        code: 'TOKEN_REVOKED'
      });
    }
  } catch (dbErr) {
    console.error('[Auth] Error al verificar lista negra de tokens:', dbErr.message);
    
    return res.status(500).json({ error: 'Error interno del servidor.' });
  }

  
  req.usuario = {
    id: payload.sub,
    username: payload.username,
    jti: payload.jti
  };

  next();
}


function generarToken(usuario) {
  const jti = `${usuario.id}_${Date.now()}_${Math.random().toString(36).slice(2)}`;
  
  return jwt.sign(
    {
      sub: usuario.id,           
      username: usuario.usuario, 
      jti                        
    },
    JWT_SECRET,
    {
      expiresIn: '2h',           
      issuer: 'gamerzone-api',   
      audience: 'gamerzone-app' 
    }
  );
}

module.exports = { requireAuth, generarToken, JWT_SECRET };
