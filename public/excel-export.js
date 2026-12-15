/* Exportação XLSX local, sem CDN: não expõe dados a serviços externos.
 * Gera Office Open XML (ZIP) com 6 abas, filtros e cabeçalhos. */
(function(){
  const xml=value=>String(value??"").replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\uFFFE\uFFFF]/g,"").replace(/&/g,"&amp;").replace(/</g,"&lt;")
    .replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&apos;");
  const alphabet=n=>{let letters="";for(let i=n+1;i>0;i=Math.floor((i-1)/26))letters=String.fromCharCode(65+(i-1)%26)+letters;return letters;};
  function worksheet(headers,rows,widths){
    const width=headers.map((x,i)=>widths?.[i]||Math.max(12,Math.min(44,String(x).length+6)));
    const cols='<cols>'+width.map((w,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+w+'" customWidth="1"/>').join("")+'</cols>';
    const all=[headers,...rows];
    const rowXml=all.map((row,ri)=>{
      const lines=Math.max(1,...row.map((v,ci)=>String(v??"").split("\n").reduce((n,line)=>n+Math.max(1,Math.ceil(line.length/Math.max(4,width[ci]-3))),0)));
      const height=ri===0?32:Math.min(180,Math.max(23,lines*14+6));
      return '<row r="'+(ri+1)+'" ht="'+height+'" customHeight="1">'+row.map((v,ci)=>{
        const ref=alphabet(ci)+(ri+1),numeric=ri>0&&typeof v==="number"&&Number.isFinite(v);
        const style=ri===0?1:numeric?(ri%2?2:4):(ri%2?0:3);
        if(numeric)return '<c r="'+ref+'" s="'+style+'"><v>'+v+'</v></c>';
        return '<c r="'+ref+'" s="'+style+'" t="inlineStr"><is><t xml:space="preserve">'+xml(v)+'</t></is></c>';
      }).join("")+'</row>';
    }).join("");
    const range='A1:'+alphabet(headers.length-1)+Math.max(1,all.length);
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><dimension ref="'+range+'"/>'+
      '<sheetViews><sheetView showGridLines="0" workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'+
      '<sheetFormatPr defaultRowHeight="23"/>'+cols+'<sheetData>'+rowXml+'</sheetData><autoFilter ref="'+range+'"/></worksheet>';
  }
  const table=(headers,rows,widths)=>({headers,rows,widths});
  function buildSheets(data){
    const categories=[...(data.categorias||[])],groups=data.grupos_variacoes||[],reservations=data.reservas||[];
    const cmp=(a,b)=>String(a??"").localeCompare(String(b??""),"pt-BR",{sensitivity:"base",numeric:true});
    const catMap=new Map(categories.map(c=>[Number(c.id),c]));
    const category=x=>catMap.get(Number(x.categoria_id))?.nome||"Sem categoria";
    const family=x=>String(x.grupo_variacoes||"").trim();
    const available=x=>Math.max(0,Number(x.quantidade||0)-Number(x.em_uso||0));
    const presence=x=>x.modo_estoque==="disponibilidade";
    const quantities=x=>presence(x)?["","",""]:[Number(x.quantidade||0),Number(x.em_uso||0),available(x)];
    const status=x=>available(x)>0?"Disponível":"Indisponível";
    const mode=x=>presence(x)?"Disponibilidade":"Quantidade";
    const yes=x=>Number(x)===1?"Sim":"Não";
    const audience=x=>Number(x.permitir_visitantes)===1?"Visitantes (inclui PETianes)":Number(x.permitir_petianos)===1?"PETianes":"Não permitido";
    const date=v=>{const s=String(v||"");const m=s.match(/^(\d{4})-(\d{2})-(\d{2})$/);if(m)return m[3]+"/"+m[2]+"/"+m[1];if(!s)return "";const d=new Date(s.includes("T")?s:s.replace(" ","T")+"Z");return Number.isNaN(d.getTime())?s:d.toLocaleString("pt-BR",{timeZone:"America/Maceio"});};
    const items=(data.componentes||[]).filter(x=>Number(x.arquivado)!==1&&Number(catMap.get(Number(x.categoria_id))?.arquivada)!==1&&!/^FILAMENTO-\d+$/.test(x.import_key||""))
      .sort((a,b)=>cmp(category(a),category(b))||cmp(a.nome,b.nome)||Number(a.id)-Number(b.id));
    const filaments=[...(data.filamentos||[])].sort((a,b)=>cmp(a.cor,b.cor));
    const activeCategories=categories.filter(c=>Number(c.arquivada)!==1);
    categories.sort((a,b)=>Number(a.arquivada||0)-Number(b.arquivada||0)||cmp(a.nome,b.nome));
    const memberMap=new Map(),nameMap=new Map();
    for(const g of groups){const n=String(typeof g==="string"?g:g.nome||"").trim();if(n)nameMap.set(n.toLocaleLowerCase("pt-BR"),n);}
    for(const x of items){const n=family(x),k=n.toLocaleLowerCase("pt-BR");if(!k)continue;if(!nameMap.has(k))nameMap.set(k,n);if(!memberMap.has(k))memberMap.set(k,[]);memberMap.get(k).push(x);}
    const names=[...nameMap].sort((a,b)=>cmp(a[1],b[1]));
    const counted=items.filter(x=>!presence(x)),byStatus=items.filter(presence);
    const itemMap=new Map((data.componentes||[]).map(x=>[Number(x.id),x.nome]));
    const stateLabels={pendente:"Pendente",aprovada:"Aprovada",retirada:"Retirada",devolvida:"Devolvida",recusada:"Recusada",cancelada:"Cancelada"};
    const typeLabels={retirada_direta:"Retirada direta",reserva:"Reserva"};
    return [
      ["Resumo",table(["Indicador","Valor"],[
        ["Exportado em",new Date().toLocaleString("pt-BR",{timeZone:"America/Maceio"})],
        ["Materiais ativos",items.length],["Materiais com quantidade",counted.length],
        ["Materiais por disponibilidade",byStatus.length],["Por disponibilidade: disponíveis",byStatus.filter(x=>available(x)>0).length],
        ["Por disponibilidade: indisponíveis",byStatus.filter(x=>available(x)===0).length],
        ["Categorias ativas",activeCategories.length],["Grupos de vínculos",names.length],
        ["Cores de filamento",filaments.length],["Registros de movimentação",reservations.length],
        ["Nota","Quantidades de unidades diferentes não são somadas no resumo. Itens por disponibilidade não têm contagem no relatório."]
      ],[43,60])],
      ["Materiais",table(["Categoria","Material","Localização na sala","Controle de estoque","Situação","Quantidade","Em uso","Disponível","Unidade","Vínculo","Patrimônio","Identificação","Visibilidade","Empréstimo","Observações","Última alteração","ID"],items.map(x=>
        [category(x),x.nome,x.localizacao||"",mode(x),status(x),...quantities(x),presence(x)?"":x.unidade||"unidades",family(x),String(x.patrimonio||""),String(x.identificacao||""),Number(x.visivel_visitante)===1?"Todos":"Só PETianes",audience(x),x.observacoes||"",date(x.ultima_alteracao),x.id]),[24,42,34,23,18,15,12,15,15,27,20,23,18,30,45,23,10])],
      ["Vínculos",table(["Grupo","Material","Categoria","Localização","Controle de estoque","Situação","Quantidade","Em uso","Disponível","ID"],names.flatMap(([key,name])=>{
        const xs=memberMap.get(key)||[];return xs.length?xs.map(x=>[name,x.nome,category(x),x.localizacao||"",mode(x),status(x),...quantities(x),x.id]):[[name,"(Grupo vazio)","","","","","","","",""]];
      }),[30,40,23,33,23,18,15,12,15,10])],
      ["Categorias",table(["Categoria","Ativa","Visível para visitantes","PETianes retiram","Visitantes reservam","Materiais cadastrados","ID"],categories.map(c=>
        [c.nome,Number(c.arquivada)===1?"Não":"Sim",yes(c.visivel_visitante),yes(c.permitir_petianos),yes(c.permitir_visitantes),items.filter(x=>Number(x.categoria_id)===Number(c.id)).length,c.id]),[27,12,25,22,23,25,10])],
      ["Estoque",table(["Categoria","Material ou cor","Localização","Controle de estoque","Situação","Quantidade","Em uso","Disponível","Unidade","Vínculo"],[
        ...items.map(x=>[category(x),x.nome,x.localizacao||"",mode(x),status(x),...quantities(x),presence(x)?"":x.unidade||"unidades",family(x)]),
        ...filaments.map(x=>["Filamentos","Filamento "+x.cor,"","Quantidade",status(x),Number(x.quantidade||0),Number(x.em_uso||0),available(x),"rolos",""])
      ],[24,42,34,23,18,15,12,15,16,28])],
      ["Movimentações",table(["Material","Solicitante","Tipo","Situação","Quantidade","Início","Devolução prevista","Devolução efetiva","Solicitação","Contato","Observação","ID"],[...reservations].sort((a,b)=>Number(b.id)-Number(a.id)).map(x=>
        [x.componente_nome||itemMap.get(Number(x.componente_id))||"",x.nome_solicitante||"",typeLabels[x.tipo]||x.tipo||"",stateLabels[x.status]||x.status||"",Number(x.quantidade||0),date(x.data_inicio),date(x.data_devolucao),date(x.devolvido_em),date(x.solicitado_em),x.contato||"",x.observacao||"",x.id]),[38,30,20,18,15,17,21,23,23,26,45,10])]
    ];
  }
  // CRC-32 obrigatório para arquivos ZIP.
  const crcTable=Array.from({length:256},(_,n)=>{let x=n;for(let i=0;i<8;i++)x=x&1?0xedb88320^(x>>>1):x>>>1;return x>>>0;});
  function crc32(bytes){let crc=0xffffffff;for(const b of bytes)crc=crcTable[(crc^b)&255]^(crc>>>8);return (crc^0xffffffff)>>>0;}
  function u16(n){return [n&255,(n>>>8)&255];}
  function u32(n){return [n&255,(n>>>8)&255,(n>>>16)&255,(n>>>24)&255];}
  function zip(entries){
    const encoder=new TextEncoder(),chunks=[],central=[];
    let offset=0;
    const add=part=>{chunks.push(part);offset+=part.length;};
    for(const [name,data] of entries){
      const filename=encoder.encode(name),body=encoder.encode(data),size=body.length,checksum=crc32(body);
      const header=Uint8Array.from([...u32(0x04034b50),...u16(20),...u16(0x800),...u16(0),...u16(0),...u16(0),
        ...u32(checksum),...u32(size),...u32(size),...u16(filename.length),...u16(0)]);
      const thisOffset=offset;add(header);add(filename);add(body);
      central.push(Uint8Array.from([...u32(0x02014b50),...u16(20),...u16(20),...u16(0x800),...u16(0),
        ...u16(0),...u16(0),...u32(checksum),...u32(size),...u32(size),
        ...u16(filename.length),...u16(0),...u16(0),...u16(0),...u16(0),...u32(0),...u32(thisOffset),...filename]));
    }
    const centralOffset=offset;
    for(const part of central)add(part);
    const centralSize=offset-centralOffset;
    add(Uint8Array.from([...u32(0x06054b50),...u16(0),...u16(0),
      ...u16(central.length),...u16(central.length),...u32(centralSize),...u32(centralOffset),...u16(0)]));
    return new Blob(chunks,{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"});
  }
  function exportXlsx(data){
    const sheets=buildSheets(data);
    const types='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'+
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'+
      '<Default Extension="xml" ContentType="application/xml"/>'+
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'+
      '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'+
      sheets.map((_,i)=>'<Override PartName="/xl/worksheets/sheet'+(i+1)+'.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join("")+'</Types>';
    const workbook='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+
      '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'+
      '<sheets>'+sheets.map(([name],i)=>'<sheet name="'+xml(name)+'" sheetId="'+(i+1)+'" r:id="rId'+(i+1)+'"/>').join("")+'</sheets></workbook>';
    const rels='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+
      sheets.map((_,i)=>'<Relationship Id="rId'+(i+1)+'" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet'+(i+1)+'.xml"/>').join("")+
      '<Relationship Id="rId'+(sheets.length+1)+'" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>';
    const styles='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+
      '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'+
      '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font></fonts>'+
      '<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>'+
      '<fill><patternFill patternType="solid"><fgColor rgb="FF087B6C"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF1F7F6"/><bgColor indexed="64"/></patternFill></fill></fills>'+
      '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'+
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'+
      '<cellXfs count="5"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>'+
      '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>'+
      '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>'+
      '<xf numFmtId="0" fontId="0" fillId="3" borderId="0" xfId="0" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>'+
      '<xf numFmtId="0" fontId="0" fillId="3" borderId="0" xfId="0" applyFill="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
    const entries=[["[Content_Types].xml",types],["_rels/.rels",
      '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
      ["xl/workbook.xml",workbook],["xl/_rels/workbook.xml.rels",rels],["xl/styles.xml",styles],
      ...sheets.map(([_,data],i)=>["xl/worksheets/sheet"+(i+1)+".xml",worksheet(data.headers,data.rows,data.widths)])];
    const blob=zip(entries),url=URL.createObjectURL(blob),anchor=document.createElement("a");
    const date=new Date().toLocaleDateString("en-CA");
    anchor.href=url;anchor.download="inventario-pet-"+date+".xlsx";
    document.body.appendChild(anchor);anchor.click();anchor.remove();
    setTimeout(()=>URL.revokeObjectURL(url),60000);
    return {sheets:sheets.length,bytes:blob.size};
  }
  window.exportPETInventoryXLSX=exportXlsx;
})();
