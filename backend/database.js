const { createClient } = require('@supabase/supabase-js');
const path = require('path');

require('dotenv').config();
require('dotenv').config({ path: path.join(__dirname, '.env') });

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_KEY;

if (!supabaseUrl || !supabaseKey) {
  console.error('[DB] ERROR: Faltan las variables de entorno SUPABASE_URL o SUPABASE_KEY en el archivo .env.');
}

const supabase = createClient(supabaseUrl, supabaseKey);

console.log('[DB] Cliente Supabase inicializado para:', supabaseUrl);

async function limpiarTokensExpirados() {
  const ahora = new Date().toISOString();
  try {
    const { error } = await supabase
      .from('tokens_invalidados')
      .delete()
      .lt('expires_at', ahora);
    
    if (error) {
      console.error('[DB] Error al limpiar tokens expirados:', error.message);
      return 0;
    }
    return 1; 
  } catch (err) {
    console.error('[DB] Error excepcional al limpiar tokens:', err.message);
    return 0;
  }
}

module.exports = { supabase, limpiarTokensExpirados };
