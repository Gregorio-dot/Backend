const express = require('express');
const { body, validationResult } = require('express-validator');
const { v4: uuidv4 } = require('uuid');
const { supabase } = require('../database');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

// GET /api/ventas/compras - Obtener el historial de compras del usuario autenticado
router.get('/compras', requireAuth, async (req, res) => {
  try {
    const comprador_id = req.usuario.id;

    const { data: ventas, error: ventasErr } = await supabase
      .from('ventas')
      .select(`
        id,
        total,
        estado,
        created_at,
        venta_detalles (
          id,
          cantidad,
          precio_unitario,
          producto_id,
          vendedor_id,
          productos (
            id,
            nombre,
            categoria,
            descripcion
          )
        )
      `)
      .eq('comprador_id', comprador_id)
      .order('created_at', { ascending: false });

    if (ventasErr) {
      console.error('[Ventas] Error al obtener compras de Supabase:', ventasErr.message);
      throw ventasErr;
    }

    return res.json({ compras: ventas });
  } catch (err) {
    console.error('[Ventas] Error al obtener compras:', err.message);
    return res.status(500).json({ error: 'Error al obtener el historial de compras.' });
  }
});

router.post('/', requireAuth, [
  body('items').isArray({ min: 1 }).withMessage('El carrito no puede estar vacío.')
], async (req, res) => {
  const errores = validationResult(req);
  if (!errores.isEmpty()) {
    return res.status(400).json({ error: 'Datos inválidos.', detalles: errores.array() });
  }

  const { items } = req.body;
  
  try {
    
    let total = 0;
    const detalles = [];
    
    
    const venta_id = uuidv4();

    for (const item of items) {
      
      const { data: producto, error: prodErr } = await supabase
        .from('productos')
        .select('*')
        .eq('id', item.producto.id)
        .single();
        
      if (prodErr || !producto) {
        return res.status(404).json({ error: `Producto no encontrado: ${item.producto.nombre}` });
      }

      const subtotal = producto.precio * item.cantidad;
      total += subtotal;

      detalles.push({
        id: uuidv4(),
        venta_id,
        producto_id: producto.id,
        vendedor_id: producto.usuario_id,
        cantidad: item.cantidad,
        precio_unitario: producto.precio
      });
    }

    
    const { error: ventaErr } = await supabase
      .from('ventas')
      .insert({
        id: venta_id,
        comprador_id: req.usuario.id,
        total,
        estado: 'completada',
        created_at: new Date().toISOString()
      });

    if (ventaErr) throw ventaErr;

    
    const { error: detallesErr } = await supabase
      .from('venta_detalles')
      .insert(detalles);

    if (detallesErr) throw detallesErr;

    console.log(`[Ventas] Nueva venta creada. ID: ${venta_id}, Total: $${total}`);

    return res.status(201).json({ mensaje: 'Compra registrada exitosamente.', venta_id });
  } catch (err) {
    console.error('[Ventas] Error registrando venta:', err.message);
    return res.status(500).json({ error: 'Error interno del servidor.' });
  }
});

module.exports = router;
