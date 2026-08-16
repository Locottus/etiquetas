(async () => {
  const db = require('./src/config/database');
  const empresas = await db.query('select id, nombre, zkong_store_id from empresa order by nombre');
  const tiendas = await db.query('select id, empresa_id, nombre, zkong_store_id from tienda order by empresa_id, nombre');
  const etiquetas = await db.query("select empresa_id, tienda_id, product_code, item_title from etiqueta where lower(coalesce(item_title,'')) = lower('CocaCola 20oz') order by empresa_id, tienda_id");

  console.log('EMPRESAS', empresas.rows.length);
  console.log(empresas.rows);
  console.log('TIENDAS', tiendas.rows.length);
  console.log(tiendas.rows);
  console.log('ETIQUETAS_COCA', etiquetas.rows.length);
  console.log(etiquetas.rows);
  process.exit(0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
