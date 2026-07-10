const express = require('express');
const { body, param, validationResult } = require('express-validator');
const { v4: uuidv4 } = require('uuid');
const { supabase } = require('../database');
const { requireAuth } = require('../middleware/auth');

const parseTags = (descripcion) => {
  let imagen = null;
  let autoDiscount = null;
  let precioOriginal = null;
  let descuentoAplicado = null;
  let desc = descripcion || '';

  while (desc.startsWith('[')) {
    const cierreIdx = desc.indexOf(']');
    if (cierreIdx === -1) break;

    const tag = desc.substring(1, cierreIdx);
    if (tag.startsWith('IMG:')) {
      imagen = tag.substring(4);
    } else if (tag.startsWith('AUTO_DISCOUNT:')) {
      autoDiscount = Number(tag.substring(14));
    } else if (tag.startsWith('PRECIO_ORIGINAL:')) {
      precioOriginal = Number(tag.substring(16));
    } else if (tag.startsWith('DESCUENTO_APLICADO:')) {
      descuentoAplicado = Number(tag.substring(19));
    } else {
      break;
    }
    desc = desc.substring(cierreIdx + 1);
  }

  return { imagen, autoDiscount, precioOriginal, descuentoAplicado, desc };
};

const compileTags = ({ imagen, autoDiscount, precioOriginal, descuentoAplicado, desc }) => {
  let result = '';
  if (imagen) result += `[IMG:${imagen}]`;
  if (autoDiscount) result += `[AUTO_DISCOUNT:${autoDiscount}]`;
  if (precioOriginal) result += `[PRECIO_ORIGINAL:${precioOriginal}]`;
  if (descuentoAplicado) result += `[DESCUENTO_APLICADO:${descuentoAplicado}]`;
  result += desc || '';
  return result;
};

const router = express.Router();




router.get('/', async (req, res) => {
  try {
    
    const { data: productos, error } = await supabase
      .from('productos')
      .select(`
        id,
        usuario_id,
        nombre,
        precio,
        categoria,
        descripcion,
        created_at,
        usuarios (usuario),
        venta_detalles (id)
      `)
      .order('created_at', { ascending: false })
      .limit(100);

    if (error) {
      throw error;
    }

    const responseList = (productos || []).map(p => ({
      id: p.id,
      usuario_id: p.usuario_id,
      nombre: p.nombre,
      precio: p.precio,
      categoria: p.categoria,
      descripcion: p.descripcion,
      created_at: p.created_at,
      autor: p.usuarios ? p.usuarios.usuario : 'Desconocido',
      vendido: p.venta_detalles && p.venta_detalles.length > 0
    }));

    return res.json({ productos: responseList, publicaciones: responseList });
  } catch (err) {
    console.error('[Productos] Error al listar:', err.message);
    return res.status(500).json({ error: 'Error interno del servidor.' });
  }
});

router.get('/mis', requireAuth, async (req, res) => {
  try {
    const { data: productos, error } = await supabase
      .from('productos')
      .select(`
        *,
        venta_detalles (id)
      `)
      .eq('usuario_id', req.usuario.id)
      .order('created_at', { ascending: false });

    if (error) {
      throw error;
    }

    const responseList = (productos || []).map(p => ({
      ...p,
      venta_detalles: undefined,
      vendido: p.venta_detalles && p.venta_detalles.length > 0
    }));

    return res.json({ productos: responseList, publicaciones: responseList });
  } catch (err) {
    console.error('[Productos] Error al obtener mis productos:', err.message);
    return res.status(500).json({ error: 'Error interno del servidor.' });
  }
});




const reglasCrear = [
  body('nombre')
    .trim().notEmpty().withMessage('El nombre del producto es obligatorio.')
    .isLength({ min: 3, max: 200 }).withMessage('El nombre debe tener entre 3 y 200 caracteres.')
    .escape(),

  body('precio')
    .notEmpty().withMessage('El precio es obligatorio.')
    .isInt({ min: 1, max: 999999999 }).withMessage('El precio debe ser un número positivo.')
    .toInt(),

  body('categoria')
    .notEmpty().withMessage('La categoría es obligatoria.')
    .isIn([
      'mouse', 'teclado', 'audifonos', 'monitor', 'microfono', 
      'tarjetas-graficas', 'procesadores', 'ram', 'hdd', 'ssd', 
      'placas-madre', 'ram-notebooks', 'disco-duro-notebook', 
      'pc-armado', 'notebooks', 'gabinete', 'ventiladores-gabinete', 'fuentes-poder'
    ]).withMessage('Categoría inválida.'),

  body('descripcion')
    .trim().notEmpty().withMessage('La descripción es obligatoria.')
    .custom((value, { req }) => {
      let tagsPart = '';
      let textPart = value || '';
      
      while (textPart.startsWith('[')) {
        const cierreIdx = textPart.indexOf(']');
        if (cierreIdx === -1) break;
        
        tagsPart += textPart.substring(0, cierreIdx + 1);
        textPart = textPart.substring(cierreIdx + 1);
      }

      if (!textPart.trim()) {
        throw new Error('La descripción no puede estar vacía.');
      }
      if (textPart.length < 10) {
        throw new Error('La descripción debe tener al menos 10 caracteres.');
      }
      if (textPart.length > 1000) {
        throw new Error('La descripción no puede superar los 1000 caracteres.');
      }
      
      const escapeHTML = (str) => {
        return str
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;')
          .replace(/'/g, '&#x27;')
          .replace(/\//g, '&#x2F;');
      };
      
      req.body.descripcion = tagsPart + escapeHTML(textPart.trim());
      return true;
    })
];

router.post('/', requireAuth, reglasCrear, async (req, res) => {
  const errores = validationResult(req);
  if (!errores.isEmpty()) {
    return res.status(400).json({
      error: 'Datos inválidos.',
      detalles: errores.array().map(e => e.msg)
    });
  }

  const { nombre, precio, categoria, descripcion } = req.body;

  try {
    
    const { count, error: countError } = await supabase
      .from('productos')
      .select('*', { count: 'exact', head: true })
      .eq('usuario_id', req.usuario.id);

    if (countError) {
      throw countError;
    }

    if (count >= 20) {
      return res.status(429).json({
        error: 'Has alcanzado el límite máximo de 20 productos activas.'
      });
    }

    const parsedTags = parseTags(descripcion);
    parsedTags.precioOriginal = precio;
    const descripcionConTags = compileTags(parsedTags);

    const nuevaPublicacion = {
      id: uuidv4(),
      usuario_id: req.usuario.id,
      nombre,
      precio,
      categoria,
      descripcion: descripcionConTags,
      created_at: new Date().toISOString()
    };

    const { error: insertError } = await supabase
      .from('productos')
      .insert(nuevaPublicacion);

    if (insertError) {
      throw insertError;
    }

    console.log(`[Productos] Nueva: "${nombre}" por ${req.usuario.username}`);

    return res.status(201).json({
      mensaje: 'Producto creada correctamente.',
      producto: nuevaPublicacion
    });
  } catch (err) {
    console.error('[Productos] Error al crear:', err.message);
    return res.status(500).json({ error: 'Error interno del servidor.' });
  }
});




router.patch('/:id/descuento', requireAuth, async (req, res) => {
  const { id } = req.params;
  const { porcentaje } = req.body;

  const pctNum = Number(porcentaje);
  const DESCUENTOS_PERMITIDOS = [0, 10, 15, 20, 25, 30, 40, 50, 60, 70, 75, 80, 90, 95];
  if (isNaN(pctNum) || !DESCUENTOS_PERMITIDOS.includes(pctNum)) {
    return res.status(400).json({ error: 'Porcentaje de descuento inválido.' });
  }

  try {
    const { data: producto, error: findError } = await supabase
      .from('productos')
      .select('usuario_id, precio, nombre, descripcion')
      .eq('id', id)
      .maybeSingle();

    if (findError) throw findError;
    if (!producto) return res.status(404).json({ error: 'Producto no encontrada.' });
    if (producto.usuario_id !== req.usuario.id) {
      return res.status(403).json({ error: 'No tienes permiso para modificar esta publicación.' });
    }

    const parsed = parseTags(producto.descripcion);
    const originalPrice = parsed.precioOriginal || producto.precio;
    const currentDiscount = parsed.descuentoAplicado || 0;

    let nuevoPrecio;
    if (pctNum === 0) {
      nuevoPrecio = originalPrice;
      parsed.descuentoAplicado = 0;
    } else {
      if (pctNum <= currentDiscount) {
        return res.status(400).json({ error: `El porcentaje de descuento debe ser mayor al actual (${currentDiscount}%).` });
      }
      nuevoPrecio = Math.round(originalPrice * (1 - pctNum / 100));
      parsed.descuentoAplicado = pctNum;
    }

    parsed.precioOriginal = originalPrice;
    const nuevaDescripcion = compileTags(parsed);

    const { error: updateError } = await supabase
      .from('productos')
      .update({ 
        precio: nuevoPrecio,
        descripcion: nuevaDescripcion
      })
      .eq('id', id);

    if (updateError) throw updateError;

    console.log(`[Productos] Descuento ${pctNum}% aplicado a "${producto.nombre}" → $${nuevoPrecio} (Original: $${originalPrice})`);

    return res.json({
      mensaje: pctNum === 0 ? 'Oferta quitada correctamente.' : `Descuento del ${pctNum}% aplicado correctamente.`,
      precio_anterior: producto.precio,
      precio_nuevo: nuevoPrecio
    });
  } catch (err) {
    console.error('[Productos] Error al aplicar descuento:', err.message);
    return res.status(500).json({ error: 'Error interno del servidor.' });
  }
});

router.put('/:id', requireAuth, reglasCrear, async (req, res) => {
  const errores = validationResult(req);
  if (!errores.isEmpty()) {
    return res.status(400).json({
      error: 'Datos inválidos.',
      detalles: errores.array().map(e => e.msg)
    });
  }

  const { id } = req.params;
  const { nombre, precio, categoria, descripcion } = req.body;

  try {
    const { data: producto, error: findError } = await supabase
      .from('productos')
      .select('usuario_id, descripcion, precio')
      .eq('id', id)
      .maybeSingle();

    if (findError) throw findError;
    if (!producto) {
      return res.status(404).json({ error: 'Producto no encontrado.' });
    }

    if (producto.usuario_id !== req.usuario.id) {
      return res.status(403).json({ error: 'No tienes permiso para editar este producto.' });
    }

    const { error: updateError } = await supabase
      .from('productos')
      .update({
        nombre,
        precio,
        categoria,
        descripcion
      })
      .eq('id', id);

    if (updateError) throw updateError;

    console.log(`[Productos] Modificada: "${nombre}" por ${req.usuario.username}`);

    return res.json({ mensaje: 'Producto actualizado correctamente.' });
  } catch (err) {
    console.error('[Productos] Error al actualizar:', err.message);
    return res.status(500).json({ error: 'Error interno del servidor.' });
  }
});

router.delete('/:id', requireAuth, async (req, res) => {
  const { id } = req.params;

  try {
    const { data: producto, error: findError } = await supabase
      .from('productos')
      .select('usuario_id')
      .eq('id', id)
      .maybeSingle();

    if (findError) {
      throw findError;
    }

    if (!producto) {
      return res.status(404).json({ error: 'Producto no encontrada.' });
    }

    
    if (producto.usuario_id !== req.usuario.id) {
      return res.status(403).json({
        error: 'No tienes permiso para eliminar esta publicación.'
      });
    }

    const { error: deleteError } = await supabase
      .from('productos')
      .delete()
      .eq('id', id);

    if (deleteError) {
      if (deleteError.code === '23503') {
        return res.status(400).json({
          error: 'No se puede eliminar este producto porque ya ha sido vendido (tiene registros de venta asociados).'
        });
      }
      throw deleteError;
    }

    console.log(`[Productos] ID ${id} eliminada por ${req.usuario.username}`);

    return res.json({ mensaje: 'Producto eliminada correctamente.' });
  } catch (err) {
    if (err.code === '23503') {
      return res.status(400).json({
        error: 'No se puede eliminar este producto porque ya ha sido vendido (tiene registros de venta asociados).'
      });
    }
    console.error('[Productos] Error al eliminar:', err.message);
    return res.status(500).json({ error: 'Error interno del servidor.' });
  }
});

module.exports = router;
