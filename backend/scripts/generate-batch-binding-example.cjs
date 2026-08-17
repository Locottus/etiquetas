// Script para generar ejemplo de Batch Binding
// Este archivo demuestra cómo usar el endpoint de batch binding

const fs = require('fs');
const XLSX = require('xlsx');

// Datos de ejemplo para batch binding
const batchBindingExamples = [
  {
    productCode: '2000123456',
    priceTagCode: 'A0A3B807F374',
    storeId: '1588041156676',
    shelfNum: 'A-01',
    apMac: 'A0A3B962E350'
  },
  {
    productCode: '2000123457',
    priceTagCode: 'A0A3B807F375',
    storeId: '1588041156676',
    shelfNum: 'A-02',
    apMac: 'A0A3B962E350'
  },
  {
    productCode: '2000123458',
    priceTagCode: 'A0A3B807F376',
    storeId: '1588041156676',
    shelfNum: 'A-03',
    apMac: ''
  },
  {
    productCode: '2000123459',
    priceTagCode: 'A0A3B807F377',
    storeId: '1588041156676',
    shelfNum: '',
    apMac: ''
  }
];

// Crear workbook
const workbook = XLSX.utils.book_new();
const worksheet = XLSX.utils.json_to_sheet(batchBindingExamples);

// Ajustar ancho de columnas
worksheet['!cols'] = [
  { wch: 20 }, // productCode
  { wch: 20 }, // priceTagCode
  { wch: 20 }, // storeId
  { wch: 15 }, // shelfNum
  { wch: 20 }  // apMac
];

XLSX.utils.book_append_sheet(workbook, worksheet, 'Batch Binding');

// Guardar archivo
const outputPath = './docs/ejemplo_batch_binding.xlsx';
XLSX.writeFile(workbook, outputPath);

console.log(`✓ Archivo de ejemplo creado: ${outputPath}`);
console.log(`Total de filas: ${batchBindingExamples.length}`);
