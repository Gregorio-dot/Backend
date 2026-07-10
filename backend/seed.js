const { createClient } = require('@supabase/supabase-js');
const { v4: uuidv4 } = require('uuid');
const path = require('path');
const fs = require('fs');


require('dotenv').config({ path: path.join(__dirname, '.env') });

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_KEY;

if (!supabaseUrl || !supabaseKey) {
  console.error('[Seeder] ERROR: Faltan las variables de entorno SUPABASE_URL o SUPABASE_KEY.');
  process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseKey);


const frontendDataPath = path.join(__dirname, '..', 'frontend', 'src', 'data', 'productos.js');

if (!fs.existsSync(frontendDataPath)) {
  console.error(`[Seeder] ERROR: No se encontró el archivo ${frontendDataPath}`);
  process.exit(1);
}

const productosRaw = fs.readFileSync(frontendDataPath, 'utf8');


let productos = [];
try {
  
  let jsCode = productosRaw.replace('export default productos;', '');
  jsCode = jsCode.replace('const productos =', 'return');
  const func = new Function(jsCode);
  productos = func();
} catch (e) {
  console.error('[Seeder] Error parseando productos.js:', e);
  process.exit(1);
}

async function seed() {
  console.log('[Seeder] Iniciando migración de productos...');

  const demoUsers = [
    {
      id: uuidv4(),
      nombre: 'Santiago Hardware',
      email: 'santiago@gamerzone.cl',
      usuario: 'santiago_hardware',
      password_hash: '$2b$12$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'
    },
    {
      id: uuidv4(),
      nombre: 'Valparaíso Gamer',
      email: 'valpo@gamerzone.cl',
      usuario: 'valpo_gamer',
      password_hash: '$2b$12$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'
    },
    {
      id: uuidv4(),
      nombre: 'Retro Collector',
      email: 'retro@gamerzone.cl',
      usuario: 'retro_collector',
      password_hash: '$2b$12$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'
    },
    {
      id: uuidv4(),
      nombre: 'Chile Modding',
      email: 'modding@gamerzone.cl',
      usuario: 'chile_modding',
      password_hash: '$2b$12$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'
    }
  ];

  const usernames = ['admin_tienda', ...demoUsers.map(u => u.usuario)];

  
  const { data: usuariosExistentes, error: fetchErr } = await supabase
    .from('usuarios')
    .select('*')
    .in('usuario', usernames);

  if (fetchErr) {
    console.error('[Seeder] Error verificando usuarios:', fetchErr.message);
    process.exit(1);
  }

  
  if (usuariosExistentes && usuariosExistentes.length > 0) {
    const idsAEliminar = usuariosExistentes.map(u => u.id);
    const { error: delProdsErr } = await supabase
      .from('productos')
      .delete()
      .in('usuario_id', idsAEliminar);

    if (delProdsErr) {
      console.error('[Seeder] Error limpiando productos anteriores:', delProdsErr.message);
    } else {
      console.log('[Seeder] Limpiados productos anteriores de usuarios demo.');
    }
  }

  
  const usuariosFinales = [];
  for (const user of demoUsers) {
    const existente = usuariosExistentes.find(u => u.usuario === user.usuario);
    if (existente) {
      usuariosFinales.push(existente);
    } else {
      const { error: insErr } = await supabase.from('usuarios').insert(user);
      if (insErr) {
        console.error(`[Seeder] Error creando usuario ${user.usuario}:`, insErr.message);
      } else {
        usuariosFinales.push(user);
        console.log(`[Seeder] Creado usuario demo: ${user.usuario}`);
      }
    }
  }

  
  let insertados = 0;
  for (let i = 0; i < productos.length; i++) {
    const prod = productos[i];
    const usuarioAsociado = usuariosFinales[i % usuariosFinales.length];

    let descripcionConTags = '';
    if (prod.imagen) {
      descripcionConTags += `[IMG:${prod.imagen}]`;
    }
    descripcionConTags += prod.desc || '';

    const producto_db = {
      id: uuidv4(),
      usuario_id: usuarioAsociado.id,
      nombre: prod.nombre,
      precio: prod.precio,
      categoria: prod.categoria,
      descripcion: descripcionConTags,
      stock: 50 
    };

    const { error: prodErr } = await supabase.from('productos').insert(producto_db);
    if (prodErr) {
      console.error(`[Seeder] Error insertando producto ${prod.nombre}:`, prodErr.message);
    } else {
      insertados++;
    }
  }

  console.log(`[Seeder] Migración finalizada. Se insertaron ${insertados} productos de un total de ${productos.length}.`);
}

seed();
