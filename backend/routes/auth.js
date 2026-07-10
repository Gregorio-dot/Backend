const express = require('express');
const bcrypt  = require('bcryptjs');
const { v4: uuidv4 } = require('uuid');
const { body, validationResult } = require('express-validator');
const { supabase } = require('../database');
const { requireAuth, generarToken } = require('../middleware/auth');
const jwt = require('jsonwebtoken');

const router = express.Router();

const reglasRegistro = [
  body('nombre')
    .trim().notEmpty().withMessage('El nombre es obligatorio.')
    .isLength({ min: 2, max: 80 }).withMessage('El nombre debe tener entre 2 y 80 caracteres.')
    .escape(),
  body('email')
    .trim().notEmpty().withMessage('El correo electrónico es obligatorio.')
    .isEmail().withMessage('Correo electrónico inválido.')
    .normalizeEmail(),
  body('usuario')
    .trim().notEmpty().withMessage('El usuario es obligatorio.')
    .isLength({ min: 3, max: 30 }).withMessage('El usuario debe tener entre 3 y 30 caracteres.')
    .matches(/^[a-zA-Z0-9_.-]+$/).withMessage('El usuario solo puede contener letras, números, guiones y puntos.')
    .escape(),
  body('password')
    .notEmpty().withMessage('La contraseña es obligatoria.')
    .isLength({ min: 8 }).withMessage('La contraseña debe tener al menos 8 caracteres.')
    .matches(/[A-Z]/).withMessage('Debe incluir al menos una mayúscula.')
    .matches(/[0-9]/).withMessage('Debe incluir al menos un número.')
    .matches(/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/).withMessage('Debe incluir al menos un carácter especial.')
];

const reglasLogin = [
  body('usuario').trim().notEmpty().withMessage('El usuario es obligatorio.').escape(),
  body('password').notEmpty().withMessage('La contraseña es obligatoria.')
];

router.post('/register', reglasRegistro, async (req, res) => {
  const errores = validationResult(req);
  if (!errores.isEmpty()) {
    return res.status(400).json({
      error: 'Datos inválidos.',
      detalles: errores.array().map(e => e.msg)
    });
  }

  const { nombre, email, usuario, password } = req.body;

  try {
    
    const { data: existe, error: findError } = await supabase
      .from('usuarios')
      .select('id')
      .or(`usuario.ilike.${usuario},email.ilike.${email}`)
      .maybeSingle();

    if (findError) {
      throw findError;
    }

    if (existe) {
      return res.status(409).json({
        error: 'El usuario o correo electrónico ya está registrado.'
      });
    }

    
    const SALT_ROUNDS = 12;
    const password_hash = await bcrypt.hash(password, SALT_ROUNDS);

    
    const nuevoUsuario = {
      id: uuidv4(),
      nombre,
      email,
      usuario,
      password_hash,
      created_at: new Date().toISOString(),
      last_login: null
    };

    const { error: insertError } = await supabase
      .from('usuarios')
      .insert(nuevoUsuario);

    if (insertError) {
      throw insertError;
    }

    const token = generarToken({ id: nuevoUsuario.id, usuario: nuevoUsuario.usuario });

    console.log(`[Auth] Usuario registrado: ${usuario} (ID: ${nuevoUsuario.id})`);

    return res.status(201).json({
      mensaje: '¡Cuenta creada con éxito!',
      token,
      usuario: {
        id: nuevoUsuario.id,
        nombre,
        email,
        usuario
      }
    });

  } catch (err) {
    console.error('[Auth] Error en registro:', err.message);
    return res.status(500).json({ error: 'Error interno del servidor.' });
  }
});




router.post('/login', reglasLogin, async (req, res) => {
  const errores = validationResult(req);
  if (!errores.isEmpty()) {
    return res.status(400).json({ error: 'Credenciales inválidas.' });
  }

  const { usuario, password } = req.body;
  const ip = req.ip || req.connection.remoteAddress;

  try {
    const { data: user, error: findError } = await supabase
      .from('usuarios')
      .select('*')
      .ilike('usuario', usuario)
      .maybeSingle();

    if (findError) {
      throw findError;
    }

    
    const hashFalso = '$2b$12$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
    const passwordValido = await bcrypt.compare(
      password,
      user ? user.password_hash : hashFalso
    );

    if (!user || !passwordValido) {
      
      await supabase
        .from('login_intentos')
        .insert({
          id: uuidv4(),
          usuario,
          ip,
          timestamp: new Date().toISOString(),
          exitoso: false
        });

      return res.status(401).json({
        error: 'Usuario o contraseña incorrectos.'
      });
    }

    
    await supabase
      .from('usuarios')
      .update({ last_login: new Date().toISOString() })
      .eq('id', user.id);

    
    await supabase
      .from('login_intentos')
      .insert({
        id: uuidv4(),
        usuario,
        ip,
        timestamp: new Date().toISOString(),
        exitoso: true
      });

    const token = generarToken({ id: user.id, usuario: user.usuario });

    console.log(`[Auth] Login exitoso: ${usuario} desde IP ${ip}`);

    return res.json({
      mensaje: '¡Bienvenido de vuelta!',
      token,
      usuario: {
        id: user.id,
        nombre: user.nombre,
        email: user.email,
        usuario: user.usuario
      }
    });

  } catch (err) {
    console.error('[Auth] Error en login:', err.message);
    return res.status(500).json({ error: 'Error interno del servidor.' });
  }
});




router.get('/me', requireAuth, async (req, res) => {
  try {
    const { data: user, error } = await supabase
      .from('usuarios')
      .select('*')
      .eq('id', req.usuario.id)
      .maybeSingle();

    if (error) {
      throw error;
    }

    if (!user) {
      return res.status(404).json({ error: 'Usuario no encontrado.' });
    }

    const { password_hash, ...datosPublicos } = user;
    return res.json({ usuario: datosPublicos });
  } catch (err) {
    console.error('[Auth] Error al obtener datos del usuario:', err.message);
    return res.status(500).json({ error: 'Error interno del servidor.' });
  }
});




router.post('/logout', requireAuth, async (req, res) => {
  const token = req.headers['authorization'].split(' ')[1];
  const payload = jwt.decode(token);
  const expiresAt = new Date(payload.exp * 1000).toISOString();

  try {
    const { error } = await supabase
      .from('tokens_invalidados')
      .insert({
        jti: payload.jti,
        expires_at: expiresAt
      });

    if (error) {
      throw error;
    }

    console.log(`[Auth] Logout: token ${payload.jti} invalidado hasta ${expiresAt}`);
    return res.json({ mensaje: 'Sesión cerrada correctamente.' });
  } catch (err) {
    console.error('[Auth] Error al invalidar token en logout:', err.message);
    return res.status(500).json({ error: 'Error interno del servidor.' });
  }
});




router.put('/profile', requireAuth, [
  body('nombre')
    .trim().notEmpty().withMessage('El nombre es obligatorio.')
    .isLength({ min: 2, max: 80 }).withMessage('El nombre debe tener entre 2 y 80 caracteres.')
    .escape(),
  body('email')
    .trim().notEmpty().withMessage('El correo electrónico es obligatorio.')
    .isEmail().withMessage('Correo electrónico inválido.')
    .normalizeEmail(),
  body('usuario')
    .trim().notEmpty().withMessage('El usuario es obligatorio.')
    .isLength({ min: 3, max: 30 }).withMessage('El usuario debe tener entre 3 y 30 caracteres.')
    .matches(/^[a-zA-Z0-9_.-]+$/).withMessage('El usuario solo puede contener letras, números, guiones y puntos.')
    .escape()
], async (req, res) => {
  const errores = validationResult(req);
  if (!errores.isEmpty()) {
    return res.status(400).json({
      error: 'Datos inválidos.',
      detalles: errores.array().map(e => e.msg)
    });
  }

  const { nombre, email, usuario } = req.body;

  try {
    
    const { data: existe, error: findError } = await supabase
      .from('usuarios')
      .select('id')
      .ilike('usuario', usuario)
      .neq('id', req.usuario.id)
      .maybeSingle();

    if (findError) {
      throw findError;
    }

    if (existe) {
      return res.status(409).json({
        error: 'El nombre de usuario ya está tomado por otra cuenta.'
      });
    }

    
    const { data: user, error } = await supabase
      .from('usuarios')
      .update({ nombre, email, usuario })
      .eq('id', req.usuario.id)
      .select('*')
      .maybeSingle();

    if (error) {
      throw error;
    }

    if (!user) {
      return res.status(404).json({ error: 'Usuario no encontrado.' });
    }

    const { password_hash, ...datosPublicos } = user;
    return res.json({
      mensaje: 'Perfil actualizado con éxito.',
      usuario: datosPublicos
    });

  } catch (err) {
    console.error('[Auth] Error al actualizar perfil:', err.message);
    return res.status(500).json({ error: 'Error interno del servidor.' });
  }
});




router.put('/password', requireAuth, [
  body('currentPassword')
    .notEmpty().withMessage('La contraseña actual es obligatoria.'),
  body('newPassword')
    .notEmpty().withMessage('La nueva contraseña es obligatoria.')
    .isLength({ min: 8 }).withMessage('La nueva contraseña debe tener al menos 8 caracteres.')
    .matches(/[A-Z]/).withMessage('Debe incluir al menos una mayúscula.')
    .matches(/[0-9]/).withMessage('Debe incluir al menos un número.')
    .matches(/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/).withMessage('Debe incluir al menos un carácter especial.')
], async (req, res) => {
  const errores = validationResult(req);
  if (!errores.isEmpty()) {
    return res.status(400).json({
      error: 'Datos inválidos.',
      detalles: errores.array().map(e => e.msg)
    });
  }

  const { currentPassword, newPassword } = req.body;

  try {
    
    const { data: user, error: findError } = await supabase
      .from('usuarios')
      .select('*')
      .eq('id', req.usuario.id)
      .maybeSingle();

    if (findError || !user) {
      return res.status(404).json({ error: 'Usuario no encontrado.' });
    }

    
    const passwordValido = await bcrypt.compare(currentPassword, user.password_hash);
    if (!passwordValido) {
      return res.status(401).json({ error: 'La contraseña actual es incorrecta.' });
    }

    
    const SALT_ROUNDS = 12;
    const password_hash = await bcrypt.hash(newPassword, SALT_ROUNDS);

    
    const { error: updateError } = await supabase
      .from('usuarios')
      .update({ password_hash })
      .eq('id', req.usuario.id);

    if (updateError) {
      throw updateError;
    }

    console.log(`[Auth] Contraseña cambiada para usuario: ${user.usuario}`);
    return res.json({ mensaje: 'Contraseña actualizada con éxito.' });

  } catch (err) {
    console.error('[Auth] Error al cambiar contraseña:', err.message);
    return res.status(500).json({ error: 'Error interno del servidor.' });
  }
});

module.exports = router;

