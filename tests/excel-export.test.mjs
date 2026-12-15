import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
let blob;
const window={};
vm.runInNewContext(readFileSync("public/excel-export.js","utf8"),{window,Blob,TextEncoder,URL:{createObjectURL:b=>{blob=b;return "blob:test"},revokeObjectURL(){}},document:{createElement:()=>({click(){},remove(){}}),body:{appendChild(){}}},setTimeout(){}});
const sample={categorias:[{id:2,nome:"Tecidos",arquivada:0},{id:1,nome:"Ferramentas",arquivada:0}],componentes:[
{id:1,nome:"Tecido",categoria_id:2,localizacao:"Prateleira D",modo_estoque:"disponibilidade",quantidade:1,em_uso:0},
{id:2,nome:"Lixa",categoria_id:1,localizacao:"Caixa de Ferramentas",quantidade:5,em_uso:2,patrimonio:"000123"},
{id:3,nome:"Espelho filamento",categoria_id:1,import_key:"FILAMENTO-7",quantidade:1}],
filamentos:[{cor:"Azul",quantidade:4,em_uso:1}],reservas:[],grupos_variacoes:[]};
assert.equal(window.exportPETInventoryXLSX(sample).sheets,6);
const bytes=Buffer.from(await blob.arrayBuffer()),parts=new Map();
for(let p=0;p+30<bytes.length&&bytes.readUInt32LE(p)===0x04034b50;){
 const size=bytes.readUInt32LE(p+18),nl=bytes.readUInt16LE(p+26),el=bytes.readUInt16LE(p+28),name=bytes.subarray(p+30,p+30+nl).toString(),start=p+30+nl+el;
 parts.set(name,bytes.subarray(start,start+size).toString());p=start+size;
}
const materials=parts.get("xl/worksheets/sheet2.xml"),stock=parts.get("xl/worksheets/sheet5.xml");
assert.ok(materials.indexOf("Lixa")<materials.indexOf("Tecido"));
assert.match(materials,/Caixa de Ferramentas/);
assert.match(materials,/Prateleira D/);
assert.match(materials,/000123/);
assert.match(materials,/<c r="F2" s="2"><v>5<\/v><\/c>/);
assert.match(materials,/<c r="F3" s="3" t="inlineStr"><is><t xml:space="preserve"><\/t>/);
assert.doesNotMatch(materials,/Espelho filamento/);
assert.match(stock,/Filamento Azul/);
assert.match(parts.get("xl/styles.xml"),/wrapText="1"/);
assert.match(materials,/autoFilter ref="A1:Q3"/);
console.log("Excel: seis abas, ordenação, localização, disponibilidade, estoque e estilos OK.");
