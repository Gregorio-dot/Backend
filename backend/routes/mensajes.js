const express = require('express');
const { body, validationResult } = require('express-validator');
const { v4: uuidv4 } = require('uuid');
const { supabase } = require('../database');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();


router.get('/mis', requireAuth, async (req, res) => {
  try {
    const { data: mensajes, error } = await supabase
      .from('mensajes')
      .select(`
        *,
        emisor:usuarios!mensajes_emisor_id_fkey(nombre, usuario),
        receptor:usuarios!mensajes_receptor_id_fkey(nombre, usuario)
      `)
      .or(`emisor_id.eq.${req.usuario.id},receptor_id.eq.${req.usuario.id}`)
      .order('created_at', { ascending: false });

    if (error) throw error;
    return res.json({ mensajes });
  } catch (err) {
    console.error('[Mensajes] Error al listar mensajes:', err.message);
    return res.status(500).json({ error: 'Error interno del servidor.' });
  }
});


router.post('/', requireAuth, [
  body('receptor_id').isUUID().withMessage('El receptor_id es inválido.'),
  body('asunto').trim().notEmpty().escape().withMessage('El asunto es obligatorio.'),
  body('contenido').trim().notEmpty().escape().withMessage('El contenido no puede estar vacío.')
], async (req, res) => {
  const errores = validationResult(req);
  if (!errores.isEmpty()) {
    return res.status(400).json({ error: 'Datos inválidos.', detalles: errores.array() });
  }

  const { receptor_id, asunto, contenido } = req.body;

  if (receptor_id === req.usuario.id) {
    return res.status(400).json({ error: 'No puedes enviarte un mensaje a ti mismo.' });
  }

  try {
    const nuevoMensaje = {
      id: uuidv4(),
      emisor_id: req.usuario.id,
      receptor_id,
      asunto,
      contenido,
      leido: false,
      created_at: new Date().toISOString()
    };

    const { error } = await supabase.from('mensajes').insert(nuevoMensaje);
    if (error) throw error;

    console.log(`[Mensajes] Nuevo mensaje de ${req.usuario.username} a ${receptor_id}`);

    return res.status(201).json({ mensaje: 'Mensaje enviado exitosamente.' });
  } catch (err) {
    console.error('[Mensajes] Error al enviar mensaje:', err.message);
    return res.status(500).json({ error: 'Error interno del servidor.' });
  }
});


router.patch('/:id/leido', requireAuth, async (req, res) => {
  const { id } = req.params;
  try {
    
    const { error } = await supabase
      .from('mensajes')
      .update({ leido: true })
      .eq('id', id)
      .eq('receptor_id', req.usuario.id);

    if (error) throw error;
    return res.json({ mensaje: 'Marcado como leído.' });
  } catch (err) {
    console.error('[Mensajes] Error:', err.message);
    return res.status(500).json({ error: 'Error interno.' });
  }
});

module.exports = router;
