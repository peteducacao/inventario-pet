/* Administração Inventário PET: painel próprio e responsivo. */
const ADMIN_TABS=[["painel","grid","Painel"],["materiais","box","Materiais"],["filamentos","layers","Filamentos"],["reservas","calendar","Reservas"],["usuarios","users","Usuários"],["categorias","layers","Categorias"],["historico","back","Histórico"],["configuracoes","settings","Configurações"],["ajuda","box","Ajuda"]];
function adminCounts(){
  const items=state.admin?.componentes?.filter(x=>!isArchived(x))||[];
  const reservations=state.admin?.reservas||[];
  return {items:items.length,total:items.reduce((n,x)=>n+(Number(x.quantidade)||0),0),
    used:items.reduce((n,x)=>n+(Number(x.em_uso)||0),0),
    available:items.reduce((n,x)=>n+stock(x),0),
    pending:reservations.filter(x=>x.status==="pendente"||(x.status==="retirada"&&x.devolucao_solicitada_em)).length};
}
function adminLastUpdate(){
  const items=state.admin?.componentes||[];
  const sorted=[...items.map(x=>x.ultima_alteracao),...(state.admin?.filamentos||[]).map(x=>x.atualizado_em)].filter(Boolean).sort();
  const last=sorted.at(-1),source=state.admin?.configuracoes?.inventario_fonte_atualizacao;
  return "Atualizado: "+(last?niceDate(last):source||"—")+(source?" · Planilha-base: "+source:"");
}
async function enterAdmin(silent=false){
  try{
    if(!state.admin)await adminReload();
    else await adminReload();
    adminModal();
  }catch(error){
    state.admin=null;
    if(silent){stored("pet_admin_open","0");$("#admin-stage").hidden=true;document.body.classList.remove("admin-mode");return;}
    if(error.message.includes("Entre no painel")||error.message.includes("401"))return openAdmin();
    toast(error.message,true);
  }
}
function adminModal(){
  if(!state.admin)return enterAdmin();
  closeModal();
  $("#admin-stage").hidden=false;
  $("#admin-stage").classList.remove("admin-loading");
  document.body.classList.add("admin-mode");
  stored("pet_admin_open","1");
  // Não transformar acesso ao Admin em sessão pessoal.
  if(document.body.dataset.adminRoute==="true")sessionStorage.setItem("pet_check_identity_after_admin","1");
  state.tab=UI.adminTab;
  adminBuild();
}
function adminBuild(){
  if(!state.admin)return;
  const stage=$("#admin-stage"),counts=adminCounts();
  const current=ADMIN_TABS.find(t=>t[0]===UI.adminTab)||ADMIN_TABS[0];
  stage.innerHTML='<div class="admin-layout"><aside class="admin-sidebar" id="admin-sidebar">'+
    '<div class="admin-brand"><span class="brand-mark">'+iconSvg("box",28)+'</span><span>Inventário PET</span></div>'+
    '<nav class="admin-nav">'+ADMIN_TABS.map(([key,ico,label])=>'<button type="button" data-admin-tab="'+key+'" class="'+(UI.adminTab===key?"active":"")+'">'+iconSvg(ico)+' <span>'+label+'</span>'+(key==="reservas"&&counts.pending?'<span class="nav-badge">'+counts.pending+'</span>':"")+'</button>').join("")+'</nav>'+
    '<div class="admin-side-bottom"><span class="admin-updated">'+esc(adminLastUpdate())+'</span>'+
    '<a href="/" id="admin-back" class="admin-sidebar-link">'+iconSvg("back",16)+' Voltar ao inventário</a>'+
    '<button type="button" id="admin-logout" style="background:#f36e6e22">'+iconSvg("logout",16)+' Sair da administração</button></div></aside>'+
    '<div class="admin-main"><header class="admin-top"><div style="display:flex;align-items:center;gap:11px">'+
    '<button type="button" class="admin-menu-toggle" id="admin-menu-toggle" aria-label="Abrir menu">'+iconSvg("menu")+'</button>'+
    '<div><h1>'+esc(current[2])+'</h1><small>Inventário do PET Educação</small></div></div>'+
    '<div class="admin-right"><button id="admin-notifications" type="button" class="nav-icon admin-bell" aria-label="Solicitações pendentes">'+iconSvg("bell")+
    (counts.pending?'<span class="notification-count">'+counts.pending+'</span>':"")+'</button>'+
    '<button id="admin-account" type="button" class="admin-person"><span class="avatar">'+esc((state.actor||"A")[0].toUpperCase())+'</span><span>'+esc(state.actor||"Administrador")+'</span>'+iconSvg("down",15)+'</button></div></header>'+
    '<div id="admin-content"></div><footer class="admin-status-foot">'+esc(adminLastUpdate())+'</footer></div></div>';
  $$("[data-admin-tab]",stage).forEach(b=>b.onclick=()=>selectAdminTab(b.dataset.adminTab));
  // O link href="/" permite abrir em nova guia.
  $("#admin-logout").onclick=logoutAdmin;
  $("#admin-menu-toggle").onclick=()=>$("#admin-sidebar").classList.toggle("is-open");
  $("#admin-notifications").onclick=()=>selectAdminTab("reservas");
  $("#admin-account").onclick=async()=>{
    const yes=await niceModalConfirm("Sair da administração?","Sua sessão administrativa será encerrada.","Sair",true);
    if(yes)await performAdminLogout();
  };
  adminContent();
}
function leaveAdminWithoutLogout(){
  if(document.body.dataset.adminRoute==="true"){location.href="/";return;}
  stored("pet_admin_open","0");
  $("#admin-stage").hidden=true;document.body.classList.remove("admin-mode");
  closeModal();finalRender();
}
async function logoutAdmin(){
  if(await niceModalConfirm("Sair da administração?","Você voltará ao inventário. Para administrar novamente, será necessário entrar com a senha.","Deslogar",true))await performAdminLogout();
}
async function performAdminLogout(){
  try{await api("/api/logout","POST",{});}
  catch(error){toast("Falha ao encerrar a sessão: "+error.message,true);return;}
  state.admin=null;
  stored("pet_admin_open","0");
  closeModal();
  if(document.body.dataset.adminRoute==="true"){
    // Redirecionar apenas depois de invalidar a sessão; nunca reconstruir
    // um modal sobre a página que está navegando para fora do Admin.
    window.location.replace("/");
    return;
  }
  leaveAdminWithoutLogout();
  flashPopup("Até logo!","Você saiu da administração.");
}
function selectAdminTab(tab){
  if(!ADMIN_TABS.some(x=>x[0]===tab))tab="painel";
  UI.adminTab=tab;state.tab=tab;stored("pet_admin_tab",tab);
  if(tab==="reservas")UI.reservationPage=1;
  adminBuild();
  document.querySelector(".admin-main")?.scrollIntoView({block:"start"});
}
function adminContent(){
  const content=$("#admin-content");if(!content)return;
  if(UI.adminTab==="painel")return adminDashboard(content);
  if(UI.adminTab==="materiais")return adminMaterials(content);
  if(UI.adminTab==="filamentos")return adminFilaments(content);
  if(UI.adminTab==="reservas")return adminReservations(content);
  if(UI.adminTab==="usuarios")return adminUsers(content);
  if(UI.adminTab==="categorias")return adminCategories(content);
  if(UI.adminTab==="historico")return adminHistory(content);
  if(UI.adminTab==="ajuda")return adminHelp(content);
  return adminSettings(content);
}
function dashboardRecentEvent(log){
  const kind=String(log.tipo||"sistema").toLowerCase();
  const config={
    material:{emoji:"📦",label:"Material",tab:"materiais"},
    categoria:{emoji:"🗂️",label:"Categoria",tab:"categorias"},
    filamento:{emoji:"🧵",label:"Filamento",tab:"filamentos"},
    reserva:{emoji:"📋",label:"Reserva",tab:"reservas"},
    usuario:{emoji:"👤",label:"Usuário",tab:"usuarios"},
    sistema:{emoji:"⚙️",label:"Sistema",tab:"historico"}
  }[kind]||{emoji:"📝",label:"Alteração",tab:"historico"};
  return '<button type="button" class="dashboard-change" data-dashboard-log-id="'+attr(log.id)+'" aria-label="'+attr(config.label+': '+log.acao+'. '+(log.descricao||"")+'. Abrir '+config.tab)+'">'+
    '<span class="dashboard-change-emoji" aria-hidden="true">'+config.emoji+'</span>'+
    '<span class="dashboard-change-content"><span class="dashboard-change-title">'+esc(log.acao||"Alteração")+' · '+esc(config.label)+'</span>'+
    '<span class="dashboard-change-description">'+esc(log.descricao||"Sem detalhes adicionais")+'</span>'+
    '<span class="dashboard-change-date">'+esc(niceDate(log.criado_em))+' · '+esc(log.responsavel||"Admin")+'</span></span>'+
    '<span class="dashboard-change-chevron" aria-hidden="true">'+iconSvg("chevron",19)+'</span>'+
    '</button>';
}
function dashboardOpenEvent(log){
  const destinations={material:"materiais",categoria:"categorias",filamento:"filamentos",reserva:"reservas",usuario:"usuarios",sistema:"historico"};
  const tab=destinations[log.tipo]||"historico";
  if(tab==="materiais"){
    const item=log.registro_id!=null?state.admin?.componentes?.find(x=>String(x.id)===String(log.registro_id)):null;
    // Não existe mais seção Arquivados. Histórico mantém o registro mesmo após exclusão.
    UI.adminCategory="all";
    UI.adminSearch=item?.nome||"";
    UI.adminPage=1;
    stored("pet_admin_category",UI.adminCategory);
    stored("pet_admin_search",UI.adminSearch);
    stored("pet_admin_page",1);
  }
  if(tab==="reservas"){
    UI.reservationFilter="todas";UI.reservationPage=1;
    stored("pet_admin_reservas","todas");
  }
  if(tab==="historico"){
    UI.logType="all";UI.logPage=1;
  }
  selectAdminTab(tab);
}
function adminDashboard(root){
  const c=adminCounts();
  root.innerHTML='<section class="admin-panel"><h2>Visão geral</h2><p>Resumo do acervo e últimas movimentações.</p>'+
    '<div class="admin-overview three dashboard-stock-overview"><div class="admin-stat"><strong>'+c.total+'</strong><span>Quantidade total</span></div>'+
    '<div class="admin-stat"><strong>'+c.used+'</strong><span>Em uso</span></div>'+
    '<div class="admin-stat"><strong>'+c.available+'</strong><span>Disponíveis</span></div></div>'+
    '<div class="dashboard-changes-head"><h3>Últimas alterações</h3><button type="button" class="outline-button small-button" id="dashboard-log-all">Ver histórico</button></div>'+
    '<div id="dashboard-recent-log" class="dashboard-changes-list" aria-live="polite"><p class="dashboard-changes-loading">Carregando alterações…</p></div></section>';
  $("#dashboard-log-all").onclick=()=>selectAdminTab("historico");
  api("/api/admin/log?pagina=1").then(data=>{
    const recent=$("#dashboard-recent-log");
    if(!recent||UI.adminTab!=="painel")return;
    const events=(data.eventos||[]).slice(0,4);
    recent.innerHTML=events.length?events.map(dashboardRecentEvent).join(""):
      '<div class="empty-state">Nenhuma alteração registrada ainda.</div>';
    $$("[data-dashboard-log-id]",recent).forEach((button,index)=>
      button.onclick=()=>dashboardOpenEvent(events[index]));
  }).catch(error=>{
    const recent=$("#dashboard-recent-log");
    if(recent&&UI.adminTab==="painel")recent.innerHTML='<div class="empty-state">Não foi possível carregar as últimas alterações. '+esc(error.message)+'</div>';
  });
}
function adminLogRow(log){
  return '<article class="admin-log-row"><strong>'+esc(log.acao)+' · '+esc(log.tipo)+'</strong>'+
    '<small>'+esc(niceDate(log.criado_em))+' · '+esc(log.responsavel||"Admin")+'</small>'+
    '<p>'+esc(log.descricao||"Sem detalhes adicionais")+'</p></article>';
}
async function adminHistory(root){
  const selected=UI.logType||"all",page=UI.logPage||1;
  root.innerHTML='<section class="admin-panel">'+
    '<div class="admin-section-head"><div><h2>Histórico de alterações</h2><p>Registra cadastros, edições, exclusões, reservas, devoluções e alterações de acesso a partir desta atualização.</p></div></div>'+
    '<div class="admin-log-controls"><label>Tipo de atividade<select id="admin-log-type">'+
    [["all","Todas"],["material","Materiais"],["categoria","Categorias"],["filamento","Filamentos"],["reserva","Reservas"],["usuario","Usuários"],["sistema","Sistema"]].map(([k,name])=>'<option value="'+k+'" '+(k===selected?'selected':'')+'>'+name+'</option>').join("")+
    '</select></label><label>Limpar automaticamente após<select id="admin-log-retention">'+
    [["nunca","Nunca"],["1","24 horas"],["3","3 dias"],["5","5 dias"],["7","7 dias"],["15","15 dias"],["30","1 mês"]].map(([k,name])=>'<option value="'+k+'">'+name+'</option>').join("")+
    '</select></label>'+
    '<button type="button" class="outline-button small-button" id="admin-log-save-period">Salvar prazo</button>'+
    '<button type="button" class="danger-button small-button" id="admin-log-clear">Limpar manualmente</button></div>'+
    '<p id="admin-log-count" style="font-size:11px;color:#6e8394"></p>'+
    '<div id="admin-log-list" class="admin-log-list"><div class="loading-placeholder">Carregando histórico…</div></div>'+
    '<nav id="admin-log-pages" class="page-controls"></nav></section>';
  $("#admin-log-type").onchange=e=>{UI.logType=e.target.value;UI.logPage=1;adminHistory(root);};
  $("#admin-log-save-period").onclick=async()=>{
    const value=$("#admin-log-retention").value;
    try{await api("/api/admin/log","POST",{acao:"configurar",prazo:value,responsavel:state.actor||"Admin"});toast("Prazo do histórico salvo.");await adminHistory(root);}
    catch(error){toast(error.message,true);}
  };
  $("#admin-log-clear").onclick=async()=>{
    const ok=await niceModalConfirm("Limpar todo o histórico?","Esta ação apaga definitivamente os eventos já registrados. Os materiais, categorias, reservas e usuários NÃO serão apagados.","Apagar histórico",true);
    if(!ok)return;
    try{const result=await api("/api/admin/log","POST",{acao:"limpar",confirmar:"LIMPAR HISTÓRICO"});UI.logPage=1;await adminHistory(root);toast(result.removidos+" eventos excluídos.");}
    catch(error){toast(error.message,true);}
  };
  $("#admin-log-pages").onclick=e=>{
    const b=e.target.closest("[data-page]");if(!b)return;
    UI.logPage=Number(b.dataset.page);adminHistory(root);
  };
  try{
    const data=await api("/api/admin/log?pagina="+page+"&tipo="+encodeURIComponent(selected));
    if(!document.contains(root)||UI.adminTab!=="historico")return;
    $("#admin-log-retention").value=data.limpeza_historico||"nunca";
    $("#admin-log-count").textContent=Number(data.total||0)+" evento(s) registrados.";
    $("#admin-log-list").innerHTML=(data.eventos||[]).map(adminLogRow).join("")||'<div class="empty-state">Nenhuma alteração neste filtro.</div>';
    $("#admin-log-pages").innerHTML=pageButtons({page:data.pagina||1,pages:Math.max(1,Math.ceil((data.total||0)/35)),total:data.total||0},"history");
  }catch(error){const el=$("#admin-log-list");if(el)el.textContent=error.message;}
}
function quantityCell(name,num,clazz=""){
  return '<div class="admin-quantity '+clazz+'"><small>'+name+'</small><strong>'+num+'</strong></div>';
}
function audienceValue(pet,visitor){
  return visitor?"visitantes":"petianos";
}
function audiencePayload(value){
  // A opção Visitantes já inclui PETianes.
  return {perfil:"combinado",permitir_petianos:true,permitir_visitantes:value==="visitantes"};
}
function loanAudienceSelect(kind,id,pet,visitor){
  const selected=audienceValue(pet,visitor);
  const options=[["petianos","PETianes"],["visitantes","Visitantes"]];
  return '<label class="loan-audience-control"><span>Habilitar empréstimo para</span>'+
    '<select class="loan-audience-select" data-loan-audience="'+kind+'" data-loan-id="'+Number(id)+'" aria-label="Habilitar empréstimo para">'+
    options.map(([value,label])=>'<option value="'+value+'"'+(value===selected?' selected':'')+'>'+label+'</option>').join("")+
    '</select></label>';
}
function adminMaterialRow(x){
  const available=stock(x);
  const presence=x.modo_estoque==="disponibilidade";
  const cat=(state.admin.categorias||[]).find(c=>Number(c.id)===Number(x.categoria_id));
  const location=String(x.localizacao||"").trim();
  const pin='<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.7"/></svg>';
  return '<div class="material-row material-edit-row" data-material-edit="'+Number(x.id)+'">'+thumb(x)+
    '<div class="material-name"><strong>'+esc(x.nome)+'</strong>'+
    '<div class="admin-material-meta"><div class="admin-material-field"><span class="admin-category-label">Categoria:</span><span>'+esc(cat?.nome||"Sem categoria")+'</span></div>'+
    '<div class="admin-material-field">'+pin+'<span class="admin-material-label">Localização:</span><span class="'+(!location?"admin-material-missing":"")+'">'+esc(location||"Não informada")+'</span></div>'+
    '<div class="admin-material-field admin-material-stock">'+iconSvg("box",15)+'<span class="admin-material-label">Estoque:</span>'+
    (presence?'<span class="admin-stock-status '+(!available?"empty":"")+'">'+(available?"Disponível":"Indisponível")+'</span>':
      '<span class="admin-stock-values"><span>Quantidade: '+moneyless(x.quantidade)+'</span><span>Em uso: '+moneyless(x.em_uso)+'</span><span>Disponível: '+moneyless(available)+'</span></span>')+'</div>'+
    (x.patrimonio?'<div class="admin-material-field"><span class="admin-material-label">Patrimônio:</span><span>'+esc(x.patrimonio)+'</span></div>':'')+
    (Number(x.visivel_visitante)===0?'<div class="admin-material-field"><span class="admin-material-label">Visibilidade:</span><span>Só PETianes</span></div>':'')+
    '</div><div class="admin-material-loan">'+loanAudienceSelect("item",x.id,Number(x.permitir_petianos)===1,Number(x.permitir_visitantes)===1)+
    (Number(cat?.permitir_petianos)!==1||Number(cat?.permitir_visitantes)!==1?'<small class="loan-audience-hint">A liberação também depende da categoria</small>':'')+'</div></div>'+
    '<div class="material-actions"><button class="square-action" type="button" title="Ver detalhes" aria-label="Ver detalhes" data-item-view="'+x.id+'">'+iconSvg("eye")+'</button>'+
    '<button class="square-action" type="button" title="Editar" aria-label="Editar" data-item-edit="'+x.id+'">'+iconSvg("edit")+'</button>'+
    '<button class="square-action danger" type="button" title="Excluir material" aria-label="Excluir material" data-item-delete="'+x.id+'">'+iconSvg("trash")+'</button></div></div>';
}
function wireMaterialActions(root){
  $$("[data-material-edit]",root).forEach(row=>row.onclick=event=>{
    if(event.target.closest("button,select,option,input,textarea,label,a,.material-actions,.loan-audience-control"))return;
    if(window.getSelection()?.toString())return;
    adminItemEditor(Number(row.dataset.materialEdit));
  });
  $$('[data-loan-audience="item"]',root).forEach(input=>input.onchange=async()=>{
    const previous=(state.admin.componentes||[]).find(x=>Number(x.id)===Number(input.dataset.loanId));
    if(!previous)return;
    const original=audienceValue(Number(previous.permitir_petianos)===1,Number(previous.permitir_visitantes)===1);
    input.disabled=true;
    try{
      await api("/api/admin/item/loans","POST",{id:previous.id,...audiencePayload(input.value)});
      await adminReload();adminBuild();toast("Permissão de empréstimo do material atualizada.");
    }catch(error){input.value=original;input.disabled=false;toast(error.message,true);}
  });
  $$("[data-item-view]",root).forEach(b=>b.onclick=()=>adminViewMaterial(Number(b.dataset.itemView)));
  $$("[data-item-edit]",root).forEach(b=>b.onclick=()=>adminItemEditor(Number(b.dataset.itemEdit)));
  $$("[data-rename-group]",root).forEach(b=>b.onclick=()=>adminRenameVariationGroup(b.dataset.renameGroup));
  $$("[data-group-links]",root).forEach(b=>b.onclick=()=>openVariantLinker(null,b.dataset.groupLinks));
  $$("[data-item-delete]",root).forEach(b=>b.onclick=()=>adminDeleteItem(Number(b.dataset.itemDelete)));
}
function adminRenameVariationGroup(name){
  const current=String(name||"").trim();
  if(!current)return;
  const members=(state.admin.componentes||[]).filter(x=>
    String(x.grupo_variacoes||"").trim().toLocaleLowerCase("pt-BR")===current.toLocaleLowerCase("pt-BR"));
  openModal("Renomear vínculo","O nome muda no grupo, não nos materiais.",
    '<form id="rename-group-form" class="modal-main">'+
    '<div class="field"><label for="rename-group-name">Nome do vínculo</label>'+
    '<input id="rename-group-name" required minlength="2" maxlength="80" value="'+attr(current)+'"></div>'+
    '<p class="notice">'+members.length+' componente(s) vinculado(s). Estoques, fotos e empréstimos serão preservados.</p>'+
    '<div class="modal-footer" style="border:0"><button class="outline-button" id="rename-group-cancel" type="button">Cancelar</button>'+
    '<button class="primary-button" id="rename-group-submit" type="submit">Salvar nome</button></div></form>');
  $("#rename-group-cancel").onclick=openLinksHub;
  $("#rename-group-form").onsubmit=async e=>{
    e.preventDefault();
    const next=$("#rename-group-name").value.trim();
    if(next.length<2){toast("Digite pelo menos dois caracteres.",true);return;}
    if(next===current){openLinksHub();return;}
    const btn=$("#rename-group-submit");btn.disabled=true;
    try{
      await api("/api/admin/variation-groups","POST",{acao:"renomear",nome:current,novo_nome:next,responsavel:state.actor||"Admin"});
      await adminReload();adminBuild();openLinksHub();toast("Vínculo renomeado para "+next+".");
    }catch(error){btn.disabled=false;toast(error.message,true);}
  };
}
function openLinksHub(){
  const raw=state.admin?.grupos_variacoes||[];
  const groups=new Map();
  for(const x of raw){
    const name=String(typeof x==="string"?x:x.nome||"").trim();
    if(name)groups.set(name.toLocaleLowerCase("pt-BR"),name);
  }
  for(const x of state.admin?.componentes||[]){
    const name=String(x.grupo_variacoes||"").trim();
    if(name&&!groups.has(name.toLocaleLowerCase("pt-BR")))groups.set(name.toLocaleLowerCase("pt-BR"),name);
  }
  const orderedGroups=[...groups.values()].sort((a,b)=>a.localeCompare(b,"pt-BR",{sensitivity:"base"}));
  openModal("Vínculos","Crie e organize grupos sem modificar os cadastros dos materiais.",
    '<div class="modal-main links-hub">'+
    '<div class="links-hub-top"><div class="field"><label for="links-hub-search">Buscar vínculos</label>'+
      '<input id="links-hub-search" type="search" placeholder="Ex.: Arduino, Pilhas..."></div>'+
      '<button type="button" class="primary-button" id="links-hub-create">+ Novo vínculo</button></div>'+
    '<form id="links-hub-new-form" hidden><label for="links-hub-new-name">Nome do novo vínculo</label>'+
      '<div class="links-hub-new-row"><input id="links-hub-new-name" maxlength="80" placeholder="Ex.: Arduino">'+
      '<button class="primary-button" type="submit">Criar</button></div></form>'+
    '<div id="links-hub-list" class="links-hub-list"></div>'+
    '<p class="hint">Excluir um vínculo não exclui materiais. Os componentes voltam à lista individual, com todo o estoque preservado.</p></div>',
    {size:"wide"});
  let busy=false;
  const list=$("#links-hub-list");
  const draw=()=>{
    const q=$("#links-hub-search").value;
    const names=orderedGroups.filter(name=>!q||matchesCatalogSearch(name,q));
    list.innerHTML=names.length?names.map(name=>{
      const count=(state.admin.componentes||[]).filter(x=>
        String(x.grupo_variacoes||"").trim().toLocaleLowerCase("pt-BR")===name.toLocaleLowerCase("pt-BR")&&!isArchived(x)).length;
      return '<div class="links-hub-row" data-link-group="'+attr(name)+'">'+
        '<div class="links-hub-name"><strong>'+esc(name)+'</strong>'+
        '<small>'+count+' '+(count===1?'material vinculado':'materiais vinculados')+'</small></div>'+
        '<div class="links-hub-actions">'+
        '<button type="button" class="primary-button small-button" data-link-open="'+attr(name)+'">Organizar</button>'+
        '<button type="button" class="outline-button small-button" data-link-photo="'+attr(name)+'">Editar imagem</button>'+
        '<button type="button" class="outline-button small-button" data-link-rename="'+attr(name)+'">Renomear</button>'+
        '<button type="button" class="danger-button small-button" data-link-delete="'+attr(name)+'">Excluir</button></div></div>';
    }).join(""):'<div class="variant-manager-empty">Nenhum vínculo encontrado.</div>';
    $$("[data-link-open]",list).forEach(btn=>btn.onclick=()=>openVariantLinker(null,btn.dataset.linkOpen));
    $$("[data-link-photo]",list).forEach(btn=>btn.onclick=()=>editVariationGroupPhoto(btn.dataset.linkPhoto));
    $$("[data-link-rename]",list).forEach(btn=>btn.onclick=()=>adminRenameVariationGroup(btn.dataset.linkRename));
    $$("[data-link-delete]",list).forEach(btn=>btn.onclick=async()=>{
      if(busy)return;
      const name=btn.dataset.linkDelete;
      const ok=await niceModalConfirm("Excluir vínculo?",
        "O grupo "+name+" será removido. Nenhum material, quantidade ou empréstimo será excluído.","Excluir vínculo",true);
      if(!ok){openLinksHub();return;}
      busy=true;
      try{
        await api("/api/admin/variation-groups","POST",{acao:"excluir",nome:name,responsavel:state.actor||"Admin"});
        await adminReload();adminBuild();openLinksHub();toast("Vínculo "+name+" excluído. Materiais preservados.");
      }catch(error){toast(error.message,true);openLinksHub();}
      finally{busy=false;}
    });
  };
  $("#links-hub-search").oninput=draw;
  $("#links-hub-create").onclick=()=>{
    const form=$("#links-hub-new-form");
    form.hidden=!form.hidden;
    if(!form.hidden)$("#links-hub-new-name").focus();
  };
  $("#links-hub-new-form").onsubmit=async e=>{
    e.preventDefault();
    if(busy)return;
    const name=$("#links-hub-new-name").value.trim();
    if(name.length<2){toast("Informe um nome com pelo menos dois caracteres.",true);return;}
    busy=true;
    try{
      await api("/api/admin/variation-groups","POST",{acao:"criar",nome:name,responsavel:state.actor||"Admin"});
      await adminReload();adminBuild();
      openVariantLinker(null,name);
      toast("Vínculo criado. Você já pode adicionar os materiais.");
    }catch(error){toast(error.message,true);}
    finally{busy=false;}
  };
  draw();
}
// A foto de capa do VÍNCULO não modifica foto, estoque ou cadastro dos integrantes.
function editVariationGroupPhoto(name){
  const key=String(name||"").trim().toLocaleLowerCase("pt-BR");
  const group=(state.admin?.grupos_variacoes||[]).find(g=>String(g.nome||"").toLocaleLowerCase("pt-BR")===key);
  if(!group){toast("Vínculo não encontrado.",true);return;}
  const members=(state.admin?.componentes||[]).filter(x=>!isArchived(x)&&String(x.grupo_variacoes||"").trim().toLocaleLowerCase("pt-BR")===key)
    .sort((a,b)=>a.nome.localeCompare(b.nome,"pt-BR",{sensitivity:"base"}));
  const current=group.imagem===PET_GROUP_DEFAULT_COVER?"padrao":
    group.imagem?"propria":group.imagem_componente_id?"integrante:"+group.imagem_componente_id:"nenhuma";
  const options='<option value="nenhuma">Sem foto do vínculo</option>'+
    '<option value="padrao">Usar imagem padrão</option>'+
    '<option value="propria" '+(current==="propria"?"selected":"")+'>Enviar foto própria</option>'+
    members.map(x=>'<option value="integrante:'+x.id+'" '+(current==="integrante:"+x.id?"selected":"")+'>Usar foto de '+esc(x.nome)+'</option>').join("");
  const form='<form id="group-photo-form" class="modal-main">'+
    '<p class="hint">Esta é a imagem do card '+esc(group.nome)+'. As fotos de '+(members.length===1?"seu integrante":"seus integrantes")+' não serão modificadas.</p>'+
    '<div class="field"><label for="group-photo-source">Imagem do vínculo</label><select id="group-photo-source">'+options+'</select></div>'+
    '<div id="group-photo-preview" class="media-preview group-photo-preview"></div>'+
    '<div class="field" id="group-photo-upload-row" hidden><label for="group-photo-upload">Enviar foto (PNG, JPG ou WebP)</label><input type="file" id="group-photo-upload" accept="image/png,image/jpeg,image/webp"><small class="hint">Você poderá ajustar o enquadramento antes de salvar.</small></div>'+
    '<div class="modal-footer"><button type="button" class="secondary-button" id="group-photo-cancel">Cancelar</button><button type="submit" class="primary-button" id="group-photo-save">Salvar imagem</button></div></form>';
  openModal("Editar imagem: "+group.nome,"Escolha a ilustração padrão, uma foto própria ou a foto de um integrante.",form,{size:"wide"});
  let own=group.imagem&&group.imagem!==PET_GROUP_DEFAULT_COVER?group.imagem:"";
  const choice=$("#group-photo-source"),preview=$("#group-photo-preview");
  const validSource=current==="propria"||current==="nenhuma"||current==="padrao"||members.some(x=>current==="integrante:"+x.id);
  choice.value=validSource?current:"nenhuma";
  const redraw=()=>{
    const selected=choice.value;
    $("#group-photo-upload-row").hidden=selected!=="propria";
    const member=selected.startsWith("integrante:")?members.find(x=>x.id===Number(selected.slice("integrante:".length))):null;
    const image=selected==="padrao"?componentArt(group.nome):
      selected==="propria"?own:member?itemImage(member):"";
    preview.innerHTML=image?'<img alt="Prévia da imagem do vínculo" src="'+attr(image)+'">':'<p class="hint">Sem foto do vínculo</p>';
  };
  choice.onchange=redraw;
  $("#group-photo-upload").onchange=async e=>{
    const file=e.target.files?.[0];if(!file)return;
    try{
      const result=await editPETCatalogPhoto(file);
      if(result){own=result;choice.value="propria";redraw();}
    }catch(error){toast(error.message,true);}
    e.target.value="";
  };
  $("#group-photo-cancel").onclick=openLinksHub;
  $("#group-photo-form").onsubmit=async e=>{
    e.preventDefault();
    const selected=choice.value;
    if(selected==="propria"&&!own){toast("Selecione uma foto para o vínculo.",true);return;}
    const btn=$("#group-photo-save");btn.disabled=true;btn.textContent="Salvando…";
    const data=selected==="padrao"?{modo:"padrao"}:
      selected==="propria"?{modo:"propria",imagem:own}:selected.startsWith("integrante:")?
      {modo:"integrante",componente_id:Number(selected.slice("integrante:".length))}:{modo:"nenhuma"};
    try{
      await api("/api/admin/variation-groups","POST",{acao:"imagem",nome:group.nome,responsavel:state.actor||"Admin",...data});
      await adminReload();adminBuild();openLinksHub();toast("Imagem do vínculo atualizada sem alterar os integrantes.");
    }catch(error){toast(error.message,true);btn.disabled=false;btn.textContent="Salvar imagem";}
  };
  redraw();
}
function adminViewMaterial(id){
  const x=state.admin.componentes.find(z=>z.id===id);if(!x)return;
  const image=itemImage(x);
  openModal(x.nome,"",'<div class="modal-main"><div class="photo-editor">'+
    '<div class="photo-editor-preview">'+(image?'<img src="'+attr(image)+'" alt="'+attr(x.nome)+'">':"")+'</div>'+
    '<div><strong>Categoria: '+esc((state.admin.categorias||[]).find(c=>Number(c.id)===Number(x.categoria_id))?.nome||"Sem categoria")+'</strong><p>'+(x.patrimonio?'Patrimônio: '+esc(x.patrimonio):'Sem patrimônio')+'</p><p>'+(x.modo_estoque==="disponibilidade"?(stock(x)>0?"Disponível":"Indisponível"):x.quantidade+' total · '+x.em_uso+' em uso · '+stock(x)+' disponível')+'</p></div></div>'+
    materialLocationMarkup(x.localizacao,!!x.localizacao_foto)+
    (x.observacoes?'<p class="notice">'+esc(x.observacoes)+'</p>':"")+

    '<p style="font-size:11px;color:#7e91a2">Última alteração: '+niceDate(x.ultima_alteracao)+'</p>'+
    '<div class="modal-footer" style="border:0;padding:14px 0 0"><button type="button" class="secondary-button" id="v2-view-close">Fechar</button><button type="button" class="primary-button" id="v2-view-edit">Editar</button></div></div>');
  wireLocationAttachment(x,true);
  $("#v2-view-close").onclick=closeModal;
  $("#v2-view-edit").onclick=()=>adminItemEditor(id);
}
async function optionalBackupBeforeDeletion(download,filename){
  if(!download)return false;
  const backup=await api("/api/admin/backup");
  saveDownload(filename+"-"+localDate()+".json",JSON.stringify(backup,null,2));
  return true;
}
function deletionBackupChoice(id){
  return '<label class="delete-backup-choice" for="'+id+'">'+
    '<input id="'+id+'" type="checkbox">'+
    '<span><strong>Deseja baixar um backup antes de excluir?</strong>'+
    '<small>Opcional. Marque para salvar uma cópia JSON no seu dispositivo.</small></span></label>';
}
function adminDeleteItem(id){
  const item=state.admin.componentes.find(x=>Number(x.id)===Number(id));
  if(!item)return;
  const active=(state.admin.reservas||[]).some(r=>Number(r.componente_id)===Number(id)&&
    ["pendente","aprovada","retirada"].includes(r.status));
  if(active){toast("Este material tem empréstimo ou reserva ativa. Encerre a movimentação antes de excluir.",true);return;}
  openModal("Excluir material definitivamente?","Confirme o que deseja fazer",
    '<form class="modal-main" id="delete-item-confirm">'+
    '<p><strong>'+esc(item.nome)+'</strong> será removido do inventário, inclusive seus registros de reservas concluídas. Esta ação não poderá ser desfeita.</p>'+
    deletionBackupChoice("delete-item-backup")+
    '<div class="modal-footer delete-confirm-actions">'+
    '<button class="secondary-button" type="button" id="delete-item-cancel">Cancelar</button>'+
    '<button class="danger-button" type="submit" id="delete-item-submit">Excluir material</button></div></form>');
  $("#delete-item-cancel").onclick=closeModal;
  $("#delete-item-confirm").onsubmit=async e=>{
    e.preventDefault();
    const btn=$("#delete-item-submit"),download=$("#delete-item-backup").checked;
    btn.disabled=true;btn.textContent=download?"Preparando backup…":"Excluindo…";
    try{
      const exported=await optionalBackupBeforeDeletion(download,"backup-antes-de-excluir-material");
      await api("/api/admin/item?id="+id,"DELETE");
      await adminReload();closeModal();adminBuild();
      toast("Material excluído."+(exported?" Backup baixado.":""));
    }catch(error){toast("Não foi possível excluir: "+error.message,true);btn.disabled=false;btn.textContent="Excluir material";}
  };
}
function adminMaterials(root){
  const cats=state.admin.categorias.filter(c=>!c.arquivada);
  if(UI.adminCategory==="archived"||(UI.adminCategory!=="all"&&!cats.some(c=>String(c.id)===UI.adminCategory))){
    UI.adminCategory="all";stored("pet_admin_category","all");
  }
  const categoryOptions='<option value="all">Todas as categorias</option>'+cats.map(c=>'<option value="'+c.id+'" '+(UI.adminCategory===String(c.id)?"selected":"")+'>'+esc(c.nome)+'</option>').join("");
  root.innerHTML='<section class="admin-panel"><div class="admin-section-head admin-materials-heading"><div><h2>Materiais cadastrados</h2></div>'+
    '<div class="buttons"><button class="outline-button" type="button" id="admin-bulk-visibility">'+iconSvg("eye",15)+' Visibilidade</button><button class="outline-button" type="button" id="admin-links-hub">'+iconSvg("box",15)+' Vínculos</button><button class="primary-button" id="admin-item-new" type="button">'+iconSvg("plus",16)+' Novo material</button></div></div>'+
    '<div class="admin-tools"><div class="search-box">'+iconSvg("search")+'<input type="search" id="admin-material-search" placeholder="Buscar materiais..." value="'+attr(UI.adminSearch)+'"></div>'+
    '<select id="admin-material-category" class="admin-filter" aria-label="Categoria">'+categoryOptions+'</select>'+
    '<select id="admin-material-sort" class="admin-sort" aria-label="Ordenação">'+sortOptions(UI.adminSort)+'</select></div>'+
    '<section class="admin-individual-area admin-materials-all" aria-label="Todos os componentes cadastrados">'+
      '<div class="admin-section-head admin-individual-heading"><div><p id="admin-individual-count" role="status" aria-live="polite"></p></div></div>'+
      '<div id="admin-material-list"></div><nav id="admin-material-pages" class="page-controls admin-paginate"></nav></section>'+
    '<div class="admin-excel-bar"><button type="button" class="outline-button" id="admin-download-excel">⬇ Baixar inventário em Excel (.xlsx)</button></div></section>';
  $("#admin-item-new").onclick=()=>adminItemEditor();
  $("#admin-bulk-visibility").onclick=()=>openBulkVisibility();
  $("#admin-links-hub").onclick=openLinksHub;
  $("#admin-download-excel").onclick=async()=>{
    const button=$("#admin-download-excel");button.disabled=true;button.textContent="Preparando Excel…";
    try {
      const content=await api("/api/admin/export");
      const file=window.exportPETInventoryXLSX(content);
      toast("Planilha Excel gerada com "+file.sheets+" abas.");
    }catch(error){toast("Falha ao exportar Excel: "+error.message,true);}
    finally{button.disabled=false;button.textContent="⬇ Baixar inventário em Excel (.xlsx)";}
  };
  $("#admin-material-search").oninput=e=>{UI.adminSearch=e.target.value;UI.adminPage=1;stored("pet_admin_search",UI.adminSearch);paintAdminMaterials()};
  $("#admin-material-category").onchange=e=>{UI.adminCategory=e.target.value;UI.adminPage=1;stored("pet_admin_category",UI.adminCategory);paintAdminMaterials()};
  $("#admin-material-sort").onchange=e=>{UI.adminSort=e.target.value;UI.adminPage=1;stored("pet_admin_sort",UI.adminSort);paintAdminMaterials()};
  $("#admin-material-pages").onclick=e=>{
    const b=e.target.closest("[data-page]");if(!b)return;
    UI.adminPage=Number(b.dataset.page);stored("pet_admin_page",UI.adminPage);paintAdminMaterials();
  };
  paintAdminMaterials();
}
function sortOptions(value){
  return [["az","A–Z"],["za","Z–A"],["recent","Última alteração"],["old","Mais antigo"],["available","Mais disponíveis"],["less","Menos disponíveis"]].map(([key,label])=>
    '<option value="'+key+'" '+(value===key?"selected":"")+'>'+label+'</option>').join("");
}
function paintAdminMaterials(){
  const list=$("#admin-material-list");if(!list)return;
  const search=String(UI.adminSearch||"").trim();
  const matches=item=>!search||[item.nome,item.patrimonio,item.identificacao]
    .some(value=>matchesCatalogSearch(value,search));
  // O painel Admin é uma lista de componentes, nunca uma apresentação por grupos.
  // Cada item aparece exatamente uma vez, independentemente de ter vínculo.
  const filtered=state.admin.componentes.filter(item=>!isArchived(item)&&
    (UI.adminCategory==="all"||String(item.categoria_id)===UI.adminCategory)&&matches(item));
  const page=paginate(ordered(filtered,UI.adminSort),UI.adminPage);
  UI.adminPage=page.page;stored("pet_admin_page",page.page);
  $("#admin-individual-count").textContent=page.total+
    (page.total===1?" material encontrado":" materiais encontrados");
  list.innerHTML=page.total?'<div class="material-list">'+page.items.map(adminMaterialRow).join("")+'</div>':
    '<div class="empty-state">Nenhum material encontrado.</div>';
  $("#admin-material-pages").innerHTML=pageButtons(page,"admin");
  wireMaterialActions($("#admin-content")||list);
}

/* Reservas: grupos mutuamente exclusivos. */
function reservationGroup(r){
  if(r.status==="pendente")return "pendente";
  if(r.status==="retirada"&&r.devolucao_solicitada_em)return "devolucoes";
  if(r.status==="retirada"&&!Number(r.sem_prazo)&&r.data_devolucao<localDate())return "atrasadas";
  if(r.status==="aprovada"||r.status==="retirada")return "ativas";
  return "concluidas";
}
function adminReservations(root){
  const all=state.admin.reservas||[];
  const filter=UI.reservationFilter;
  const filters=[["pendente","Pendentes","Pendentes"],["devolucoes","Devoluções a confirmar","A conferir"],["ativas","Ativas","Ativas"],["atrasadas","Atrasadas","Atrasadas"],["concluidas","Concluídas","Concluídas"],["todas","Todas","Todas"]];
  const counts=Object.fromEntries(filters.map(([key])=>[key,all.filter(r=>key==="todas"||reservationGroup(r)===key).length]));
  root.innerHTML='<section class="admin-panel admin-reservations-panel"><div class="admin-section-head"><div><h2>Reservas e devoluções</h2><p class="admin-res-helper">Solicitações, empréstimos e entregas para conferência.</p></div></div>'+
    '<div class="admin-res-filters" role="group" aria-label="Filtrar reservas">'+filters.map(([key,label,short])=>
      '<button type="button" class="admin-res-filter '+(filter===key?"active":"")+'" data-admin-res-filter="'+key+'" aria-label="'+label+': '+counts[key]+'" aria-pressed="'+(filter===key?'true':'false')+'"><span class="admin-res-filter-name"><span class="admin-res-filter-full">'+label+'</span><span class="admin-res-filter-short">'+short+'</span></span><strong>'+counts[key]+'</strong></button>').join("")+'</div>'+
    '<div class="admin-tools admin-res-search"><div class="search-box">'+iconSvg("search")+'<input type="search" id="admin-res-search" aria-label="Buscar reservas por material, solicitante ou número" placeholder="Buscar material, pessoa ou nº..."></div></div>'+
    '<div class="reservation-list" id="admin-res-list"></div><nav id="admin-res-pages" class="page-controls" aria-label="Páginas de reservas"></nav></section>';
  $$("[data-admin-res-filter]",root).forEach(b=>b.onclick=()=>{
    UI.reservationFilter=b.dataset.adminResFilter;
    UI.reservationPage=1;stored("pet_admin_reservas",UI.reservationFilter);adminReservations(root);
  });
  $("#admin-res-search").oninput=()=>{UI.reservationPage=1;paintReservations();};
  $("#admin-res-pages").onclick=e=>{const b=e.target.closest("[data-page]");if(!b)return;UI.reservationPage=Number(b.dataset.page);paintReservations();};
  paintReservations();
}
function reservationThumbnail(r,x){
  if(x)return thumb(x,"reservation-thumb");
  // Espelhos de filamentos não vêm no array de componentes do Admin.
  // Encontrar a cor original evita a miniatura branca dos registros.
  const filament=(state.admin.filamentos||[]).find(f=>Number(f.componente_id)===Number(r.componente_id));
  if(filament){
    const color=/^#[0-9a-fA-F]{6}$/.test(String(filament.hexadecimal||""))?filament.hexadecimal:"#dde5ec";
    return '<div class="reservation-thumb reservation-filament-thumb" role="img" aria-label="Filamento '+attr(filament.cor)+'" style="--filament-color:'+color+'">'+
      '<span class="reservation-filament-reel"><span class="reservation-filament-core"></span></span></div>';
  }
  // Reservas antigas com componente inexistente recebem ilustração local.
  return thumb({nome:r.componente_nome||"Material"},"reservation-thumb");
}
function reservationRow(r){
  const x=state.admin.componentes.find(z=>z.id===r.componente_id);
  const group=reservationGroup(r),tag={pendente:"Pendente",devolucoes:"Aguardando conferência",ativas:r.status==="aprovada"?"Aprovada":"Retirado",atrasadas:"Atrasada",concluidas:r.status==="devolvida"?"Devolvido":"Encerrada"}[group];
  const cls=group==="pendente"||group==="devolucoes"?"pending":group==="ativas"?(r.status==="retirada"?"picked":"approved"):group==="atrasadas"?"late":"";
  const actions=r.status==="pendente"?'<button class="primary-button" type="button" data-res-do="aprovar" data-id="'+r.id+'">'+iconSvg("check",14)+' Aprovar e entregar</button><button type="button" class="danger-button" data-res-do="recusar" data-id="'+r.id+'">Recusar</button>':
    r.status==="aprovada"?'<button type="button" class="outline-button" data-res-do="retirar" data-id="'+r.id+'">Regularizar aprovação antiga</button><button type="button" class="outline-button" data-res-do="recusar" data-id="'+r.id+'">Cancelar</button>':
    r.status==="retirada"?(r.devolucao_solicitada_em?'<button type="button" class="primary-button" data-res-do="devolver" data-id="'+r.id+'">Confirmar recebimento</button><button type="button" class="outline-button" data-res-do="cancelar_solicitacao_devolucao" data-id="'+r.id+'">Não recebido</button>':'<button type="button" class="primary-button" data-res-do="devolver" data-id="'+r.id+'">Registrar devolução</button>'):"";
  const mailAction=r.status==="retirada"&&!r.devolucao_solicitada_em&&(r.email_conta||r.email)?'<button type="button" class="outline-button" data-res-do="cobrar" data-id="'+r.id+'">✉ Cobrar por e-mail</button>':"";
  const reservationNote=r.observacao?'<div class="reservation-note"><span>Observação da reserva</span><p>'+esc(r.observacao)+'</p></div>':"";
  const returnNote=r.devolucao_solicitada_observacao?'<div class="reservation-note reservation-return-note"><span>Observação da devolução</span><p>'+esc(r.devolucao_solicitada_observacao)+'</p></div>':"";
  const returnReport=r.devolucao_solicitada_em?'<div class="reservation-return-report"><span>Devolução informada em</span><strong>'+esc(fmt(r.devolucao_solicitada_em))+'</strong></div>':"";
  return '<article class="reservation-row reservation-card reservation-card-'+group+'">'+
    '<div class="reservation-card-top">'+reservationThumbnail(r,x)+
    '<div class="reservation-summary"><h3>#'+esc(r.id)+' · '+esc(r.componente_nome||x?.nome||"Material")+'</h3>'+
    '<p class="reservation-person">'+esc(r.nome_solicitante)+' <span>· '+esc(r.quantidade)+' un.'+(r.tipo==="retirada_direta"?' · PETiane':'')+'</span></p>'+
    (r.contato?'<p class="reservation-contact"><strong>Contato:</strong> '+esc(r.contato)+'</p>':"")+'</div>'+
    '<span class="tag '+cls+'">'+tag+'</span></div>'+
    '<div class="reservation-details"><div class="reservation-date"><small>Retirada</small><strong>'+esc(formatDay(r.data_inicio))+'</strong></div>'+
    '<div class="reservation-date"><small>Prazo de devolução</small><strong>'+(r.sem_prazo?'Sem prazo':esc(formatDay(r.data_devolucao)))+'</strong></div>'+
    returnReport+'</div>'+
    (reservationNote||returnNote?'<div class="reservation-notes">'+reservationNote+returnNote+'</div>':"")+
    (actions||mailAction?'<div class="reservation-actions">'+actions+mailAction+'</div>':"")+'</article>';
}
function paintReservations(){
  const list=$("#admin-res-list");if(!list)return;
  const q=$("#admin-res-search")?.value?.toLowerCase().trim()||"";
  const found=state.admin.reservas.filter(r=>
    (UI.reservationFilter==="todas"||reservationGroup(r)===UI.reservationFilter)&&
    (!q||[r.componente_nome,r.nome_solicitante,r.contato,r.observacao,r.devolucao_solicitada_observacao,String(r.id)].some(v=>String(v||"").toLowerCase().includes(q))));
  const p=paginate(found,UI.reservationPage);
  UI.reservationPage=p.page;
  list.innerHTML=p.total?p.items.map(reservationRow).join(""):'<div class="empty-state">Nenhuma reserva neste filtro.</div>';
  $("#admin-res-pages").innerHTML=pageButtons(p,"reservas");
  $$("[data-res-do]",list).forEach(b=>b.onclick=()=>adminReservationAction(Number(b.dataset.id),b.dataset.resDo));
}
function confirmReservationRefusal(reservation){
  return new Promise(resolve=>{
    const body='<form class="modal-main" id="admin-refusal-form">'+
      '<p class="notice">A pessoa receberá uma notificação da recusa, se a reserva estiver vinculada à conta dela. O responsável será identificado automaticamente pela conta pessoal conectada ou como Administração do PET.</p>'+
      '<div class="field"><label for="admin-refusal-reason">Motivo da recusa (opcional)</label><textarea id="admin-refusal-reason" maxlength="500" rows="3" placeholder="Ex.: material indisponível para o período"></textarea></div>'+
      '<div class="modal-footer" style="border:0;padding:14px 0 0;display:flex;gap:8px;flex-wrap:wrap">'+
      '<button type="button" class="outline-button" id="admin-refusal-cancel">Cancelar</button>'+
      '<button type="submit" class="danger-button" id="admin-refusal-confirm">Confirmar recusa</button></div></form>';
    openModal("Recusar solicitação #"+reservation.id,"Material: "+(reservation.componente_nome||"Material"),body);
    const finish=value=>{closeModal();resolve(value);};
    $("#admin-refusal-cancel").onclick=()=>finish(null);
    const x=$("#modal-root [data-close]");if(x)x.onclick=()=>finish(null);
    $("#admin-refusal-form").onsubmit=e=>{
      e.preventDefault();
      finish({observacao:$("#admin-refusal-reason").value.trim()});
    };
  });
}
async function adminReservationAction(id,action){
  const r=state.admin.reservas.find(x=>x.id===id);if(!r)return;
  if(action==="devolver"){
    const material=r.componente_nome||state.admin.componentes.find(x=>x.id===r.componente_id)?.nome||"o material";
    if(!await niceModalConfirm("Material recebido?","Confirma que "+r.nome_solicitante+" devolveu "+r.quantidade+" unidade(s) de "+material+"?","Recebido"))return;
    try{
      await api("/api/admin/reservation","POST",{id,acao:"devolver",responsavel:"Administração"});
      await adminReload();adminBuild();toast("Recebimento confirmado. Estoque liberado.");
    }catch(error){toast(error.message,true);}
    return;
  }
  if(action==="cancelar_solicitacao_devolucao"){
    if(!await niceModalConfirm("Material não recebido?","A entrega será marcada como não recebida, e o empréstimo continuará em uso. A pessoa será avisada na conta e, se autorizado nas configurações, por e-mail.","Não recebido",true))return;
    try{
      const result=await api("/api/admin/reservation","POST",{id,acao:action,responsavel:"Administração"});
      await adminReload();adminBuild();
      toast("Entrega não confirmada; material continua em uso. "+(result.email_nao_recebido_enfileirado?"E-mail de aviso colocado na fila do Gmail.":"Nenhum e-mail enfileirado: confira as permissões e o endereço da conta."));
    }
    catch(e){toast(e.message,true);}
    return;
  }
  if(action==="cobrar"){
    try{
      const draft=await api("/api/admin/mail/preview?id="+id);
      openModal("Cobrança por e-mail #"+id,"Confira o destinatário e edite a mensagem antes de enviá-la.",
        '<form id="admin-manual-mail-form" class="modal-main">'+
        '<p class="notice"><strong>Para:</strong> '+esc(draft.destinatario)+'</p>'+
        '<div class="field"><label for="admin-mail-subject">Assunto</label><input id="admin-mail-subject" required maxlength="180" value="'+attr(draft.assunto)+'"></div>'+
        '<div class="field"><label for="admin-mail-body">Mensagem</label><textarea id="admin-mail-body" required rows="11" maxlength="5000">'+esc(draft.mensagem)+'</textarea></div>'+
        '<p class="hint">O envio respeita o cargo e o prazo. Você pode alterar o texto desta cobrança sem mudar o modelo padrão.</p>'+
        '<div class="modal-footer"><button type="button" class="secondary-button" id="admin-mail-cancel">Cancelar</button>'+
        '<button type="submit" class="primary-button" id="admin-mail-send">Colocar na fila de envio</button></div></form>');
      $("#admin-mail-cancel").onclick=closeModal;
      $("#admin-manual-mail-form").onsubmit=async e=>{
        e.preventDefault();
        const send=$("#admin-mail-send");send.disabled=true;send.textContent="Registrando…";
        try{
          const result=await api("/api/admin/mail/queue","POST",{id,assunto:$("#admin-mail-subject").value,mensagem:$("#admin-mail-body").value});
          closeModal();toast(result.mensagem||"Cobrança colocada na fila do Gmail.");
        }catch(error){toast(error.message,true);send.disabled=false;send.textContent="Colocar na fila de envio";}
      };
    }catch(e){toast(e.message,true);}
    return;
  }
  let decision=null;
  if(action==="recusar"){
    decision=await confirmReservationRefusal(r);
    if(!decision)return;
  }else{
    const descriptions={aprovar:"Aprovar e confirmar que "+r.nome_solicitante+" recebeu o material? A retirada será registrada automaticamente. Visitantes deverão solicitar a devolução e aguardar a conferência pelo Admin.",retirar:"Regularizar uma aprovação antiga e registrar a retirada?"};
    if(!await niceModalConfirm("Confirmar ação",descriptions[action]||"Confirma a operação?","Confirmar"))return;
  }
  try{
    const response=await api("/api/admin/reservation","POST",{id,acao:action,...(action==="recusar"?{}:{responsavel:"Administração"}),...(decision?{observacao:decision.observacao}:{})});
    await adminReload();adminBuild();
    if(action==="recusar"&&response.notificacao_registrada===false){
      toast("Reserva recusada, mas esta solicitação não está vinculada a uma conta: notificação não enviada.",true);
    }else{
      toast(action==="recusar"?"Recusa registrada e notificação salva.":action==="aprovar"?"Reserva aprovada e retirada registrada!":"Reserva atualizada.");
    }
  }catch(e){toast(e.message,true);}
}
/* Usuários: uma lista vertical, separada por perfil e com contadores gerais. */
let adminUserFilter="todos";
let adminUserQuery="";
async function adminUsers(root){
  root.innerHTML='<section class="admin-panel admin-users-panel"><div class="admin-section-head"><div><h2>Usuários</h2><p>Consulte os perfis e altere as permissões de cada pessoa.</p></div></div>'+
    '<div class="admin-users-summary" id="admin-users-summary" role="group" aria-label="Filtrar usuários por perfil">'+
      '<button type="button" class="admin-users-counter" data-users-view="todos" aria-pressed="true"><span>Total de usuários</span><strong data-users-count="todos">—</strong></button>'+
      '<button type="button" class="admin-users-counter" data-users-view="petiano" aria-pressed="false"><span>PETianes</span><strong data-users-count="petiano">—</strong></button>'+
      '<button type="button" class="admin-users-counter" data-users-view="visitante" aria-pressed="false"><span>Visitantes</span><strong data-users-count="visitante">—</strong></button>'+
    '</div>'+
    '<div class="admin-tools"><div class="search-box">'+iconSvg("search")+'<input type="search" id="admin-users-search" placeholder="Buscar nome, login, e-mail ou ID..." aria-label="Buscar usuários" value="'+attr(adminUserQuery)+'"></div></div>'+
    '<p class="admin-users-result" id="admin-users-result" aria-live="polite">Carregando usuários…</p>'+
    '<div id="admin-users-list" class="user-list">Carregando…</div><nav id="admin-users-pages" class="page-controls"></nav></section>';
  $$("[data-users-view]",root).forEach(button=>button.onclick=()=>{
    const filter=button.dataset.usersView;
    if(!["todos","petiano","visitante"].includes(filter))return;
    adminUserFilter=filter;UI.usersPage=1;paintUsers();
  });
  $("#admin-users-search").oninput=e=>{adminUserQuery=e.target.value;UI.usersPage=1;paintUsers();};
  $("#admin-users-pages").onclick=e=>{const b=e.target.closest("[data-page]");if(!b)return;UI.usersPage=Number(b.dataset.page);paintUsers();};
  try{
    const res=await api("/api/admin/users");
    if(!document.contains(root)||UI.adminTab!=="usuarios")return;
    UI.users=res.usuarios||[];
    UI.userTotals=res.totais||null;
    paintUsers();
  }catch(e){
    if(document.contains(root)){
      $("#admin-users-list").innerHTML='<div class="empty-state">'+esc(e.message)+'</div>';
      $("#admin-users-result").textContent="Não foi possível carregar os usuários.";
    }
  }
}
function userRow(x){
  const member=x.tag==="petiano";
  return '<div class="user-row"><span class="user-icon" aria-hidden="true">'+esc((x.nome||"P")[0].toUpperCase())+'</span>'+
    '<div class="user-info"><div class="user-name-line"><strong>'+esc(x.nome)+'</strong><span class="tag '+(member?"picked":"")+'">'+(member?"PETiano":"Visitante")+'</span></div>'+
    '<small class="user-meta">'+esc(x.login||"Sem login")+' <span aria-hidden="true">·</span> '+esc(x.id)+'</small>'+
    '<small class="user-email">'+esc(x.email||"E-mail pendente")+'</small></div>'+
    '<div class="user-actions"><button class="outline-button small-button" type="button" data-user-role="'+attr(x.id)+'" title="Alterar cargo">'+iconSvg("tag",16)+'<span>Cargo</span></button>'+
    '<button class="outline-button small-button" type="button" data-user-password="'+attr(x.id)+'" title="Redefinir senha">'+iconSvg("key",16)+'<span>Senha</span></button>'+
    '<button class="danger-button small-button" type="button" data-user-delete="'+attr(x.id)+'" title="Excluir usuário">'+iconSvg("trash",16)+'<span>Excluir</span></button></div></div>';
}
function paintUsers(){
  const list=$("#admin-users-list");if(!list)return;
  const users=UI.users||[];
  const count=key=>users.filter(x=>key==="todos"||x.tag===key).length;
  const totals=UI.userTotals||{todos:count("todos"),petiano:count("petiano"),visitante:count("visitante")};
  for(const key of ["todos","petiano","visitante"]){
    const value=key==="todos"?totals.todos:key==="petiano"?totals.petiano:totals.visitante;
    const label=$('[data-users-count="'+key+'"]');
    if(label)label.textContent=String(Number(value)||0);
    const button=$('[data-users-view="'+key+'"]');
    if(button){const active=adminUserFilter===key;button.classList.toggle("active",active);button.setAttribute("aria-pressed",String(active));}
  }
  const query=adminUserQuery.toLocaleLowerCase("pt-BR").trim();
  const found=users.filter(x=>(adminUserFilter==="todos"||x.tag===adminUserFilter)&&
    (!query||[x.nome,x.login,x.email,x.id].some(v=>String(v||"").toLocaleLowerCase("pt-BR").includes(query))));
  const sorted=[...found].sort((a,b)=>
    (a.tag==="petiano"?0:1)-(b.tag==="petiano"?0:1)||
    String(a.nome||"").localeCompare(String(b.nome||""),"pt-BR",{sensitivity:"base"}));
  const p=paginate(sorted,UI.usersPage||1);UI.usersPage=p.page;
  const groups=[["petiano","PETianes"],["visitante","Visitantes"]];
  list.innerHTML=found.length?groups.map(([tag,title])=>{
    const rows=p.items.filter(x=>x.tag===tag);
    if(!rows.length)return "";
    return '<section class="admin-user-group" aria-label="'+title+'">'+
      '<h3 class="admin-user-group-title">'+title+' <span>'+found.filter(x=>x.tag===tag).length+'</span></h3>'+
      rows.map(userRow).join("")+'</section>';
  }).join(""):'<div class="empty-state">Nenhum usuário encontrado nesta seleção.</div>';
  const result=$("#admin-users-result");
  if(result)result.textContent=found.length+" "+(found.length===1?"usuário encontrado":"usuários encontrados")+
    (query?" na busca":"");
  $("#admin-users-pages").innerHTML=pageButtons(p,"users");
  $$("[data-user-role]",list).forEach(b=>b.onclick=()=>adminToggleTag(b.dataset.userRole));
  $$("[data-user-password]",list).forEach(b=>b.onclick=()=>{
    const u=users.find(x=>x.id===b.dataset.userPassword);if(u)adminResetPasswordModal(u);
  });
  $$("[data-user-delete]",list).forEach(b=>b.onclick=()=>{
    const u=users.find(x=>x.id===b.dataset.userDelete);if(u)adminDeleteUserModal(u);
  });
}
async function adminToggleTag(id){
  const user=(UI.users||[]).find(u=>u.id===id);if(!user)return;
  const next=user.tag==="petiano"?"visitante":"petiano";
  if(!await niceModalConfirm("Alterar cargo do usuário?",user.nome+" passará a ser "+(next==="petiano"?"PETiano":"Visitante")+".","Confirmar"))return;
  try{await api("/api/admin/users","POST",{id,tag:next});await adminUsers($("#admin-content"));toast("Cargo atualizado.");}
  catch(e){toast(e.message,true);}
}
/* Categorias: arraste no desktop, use setas no celular. */
function adminCategories(root){
  const cats=(state.admin.categorias||[]).filter(x=>!x.arquivada);
  const itemCounts=cat=>{
    if(cat.nome==="Filamentos")return (state.admin.filamentos||[]).length+" cores cadastradas";
    const active=state.admin.componentes.filter(x=>Number(x.categoria_id)===Number(cat.id)&&!isArchived(x)).length;
    return active+" "+(active===1?"material":"materiais");
  };
  root.innerHTML='<section class="admin-panel"><div class="admin-section-head"><div><h2>Categorias</h2><p>Organize e defina quem pode acessar cada categoria.</p></div>'+
    '<div class="buttons"><button class="outline-button" type="button" id="v2-category-backup" title="Localizar a importação de backup JSON">Restaurar backup JSON</button><button class="primary-button" id="v2-new-category" type="button">'+iconSvg("plus",16)+' Nova categoria</button></div></div>'+
    '<div class="category-order-tools"><button class="outline-button small-button" type="button" id="v2-category-sort-az" '+(cats.length<2?'disabled':'')+'>Ordenar A–Z</button></div>'+
    '<div class="category-list" id="v2-category-list">'+cats.map((cat,i)=>
    '<div class="category-row" data-category-id="'+cat.id+'" draggable="true"><span class="drag-handle">'+iconSvg("grip")+'</span>'+
    '<strong>'+esc(cat.nome)+'</strong><small>'+itemCounts(cat)+'</small>'+
    '<small class="tag '+(Number(cat.visivel_visitante)===0?'pending':'')+'">'+(Number(cat.visivel_visitante)===0?'Só PETianes':'Todos')+'</small>'+
    loanAudienceSelect("cat",cat.id,Number(cat.permitir_petianos)===1,Number(cat.permitir_visitantes)===1)+
    '<div class="actions"><button type="button" class="square-action" data-cat-up="'+cat.id+'" '+(i===0?"disabled":"")+' aria-label="Subir">'+iconSvg("up")+'</button>'+
    '<button type="button" class="square-action" data-cat-down="'+cat.id+'" '+(i===cats.length-1?"disabled":"")+' aria-label="Descer">'+iconSvg("down")+'</button>'+
    '<button type="button" class="square-action" data-cat-edit="'+cat.id+'" aria-label="Editar">'+iconSvg("edit")+'</button>'+
    '<button type="button" class="square-action danger" data-cat-delete="'+cat.id+'" aria-label="Excluir categoria e seus materiais">'+iconSvg("trash")+'</button></div></div>').join("")+'</div>'+
    '</section>';
  $("#v2-new-category").onclick=()=>editCategory();
  $("#v2-category-sort-az").onclick=async()=>{
    const button=$("#v2-category-sort-az");
    const orderedCats=[...cats].sort((a,b)=>a.nome.localeCompare(b.nome,"pt-BR",{sensitivity:"base",numeric:true})||Number(a.id)-Number(b.id));
    if(orderedCats.every((cat,i)=>cat.id===cats[i].id)){toast("Categorias já estão em ordem alfabética.");return;}
    button.disabled=true;
    try{await commitCategoryOrder(orderedCats.map(cat=>cat.id));}
    finally{button.disabled=false;}
  };
  $("#v2-category-backup").onclick=()=>{
    selectAdminTab("configuracoes");
    const button=$("#v2-backup-import");if(button){button.scrollIntoView({behavior:"smooth",block:"center"});button.focus();}
  };
  $$('[data-loan-audience="cat"]',root).forEach(input=>input.onchange=async()=>{
    const cat=(state.admin.categorias||[]).find(c=>Number(c.id)===Number(input.dataset.loanId));if(!cat)return;
    const previous=audienceValue(Number(cat.permitir_petianos)===1,Number(cat.permitir_visitantes)===1);
    const selected=input.value,label=input.options[input.selectedIndex].text;
    if(!await niceModalConfirm("Aplicar à categoria inteira?","Habilitar empréstimos de "+cat.nome+" para "+label+". A escolha será aplicada a todos os materiais desta categoria, sem alterar empréstimos existentes.","Aplicar")){
      input.value=previous;return;
    }
    input.disabled=true;
    try{
      await api("/api/admin/category","POST",{acao:"emprestimos",id:cat.id,...audiencePayload(selected)});
      await adminReload();adminBuild();toast("Permissão aplicada a toda a categoria.");
    }catch(error){input.value=previous;input.disabled=false;toast(error.message,true);}
  });
  $$("[data-cat-up]",root).forEach(b=>b.onclick=()=>moveCategory(Number(b.dataset.catUp),-1));
  $$("[data-cat-down]",root).forEach(b=>b.onclick=()=>moveCategory(Number(b.dataset.catDown),1));
  $$("[data-cat-edit]",root).forEach(b=>b.onclick=()=>editCategory(Number(b.dataset.catEdit)));
  $$("[data-cat-delete]",root).forEach(b=>b.onclick=()=>adminDeleteCategory(Number(b.dataset.catDelete)));
  let dragged=null;
  $$("[data-category-id]",root).forEach(el=>{
    el.ondragstart=e=>{dragged=Number(el.dataset.categoryId);el.classList.add("dragging");e.dataTransfer.effectAllowed="move";};
    el.ondragend=()=>{el.classList.remove("dragging");dragged=null;};
    el.ondragover=e=>{e.preventDefault();e.dataTransfer.dropEffect="move";};
    el.ondrop=async e=>{
      e.preventDefault();const target=Number(el.dataset.categoryId);if(!dragged||target===dragged)return;
      const ids=cats.map(cat=>cat.id),a=ids.indexOf(dragged),b=ids.indexOf(target);
      if(a<0||b<0)return;ids.splice(b,0,...ids.splice(a,1));
      await commitCategoryOrder(ids);
    };
  });
}
async function commitCategoryOrder(ids){
  try{await api("/api/admin/category","POST",{acao:"ordenar",ordem:ids});await adminReload();adminBuild();toast("Ordem salva.");}
  catch(error){toast(error.message,true);}
}
function adminDeleteCategory(id){
  const cat=state.admin.categorias.find(x=>x.id===id);if(!cat)return;
  const linked=state.admin.componentes.filter(x=>x.categoria_id===id);
  const active=linked.filter(x=>!isArchived(x)).length;
  openModal("Excluir categoria e materiais","Confirmação de segurança",
    '<form id="delete-category-confirm" class="modal-main">'+
    '<p>Esta ação retirará <strong>'+esc(cat.nome)+'</strong> e '+linked.length+' material(is) do inventário, inclusive arquivados. Empréstimos já concluídos vinculados também serão excluídos.</p>'+
    '<p class="notice warning">Exclusão definitiva. Reservas ou retiradas em aberto impedem esta operação.</p>'+
    deletionBackupChoice("cat-delete-backup")+
    '<label for="cat-delete-name">Digite exatamente <strong>'+esc(cat.nome)+'</strong> para confirmar:</label>'+
    '<input id="cat-delete-name" required autocomplete="off" placeholder="'+attr(cat.nome)+'">'+
    '<div class="confirm-actions"><button class="secondary-button" type="button" id="cat-delete-cancel">Cancelar</button>'+
    '<button class="danger-button" type="submit" id="cat-delete-submit">Excluir categoria e materiais</button></div></form>');
  $("#cat-delete-cancel").onclick=closeModal;
  $("#delete-category-confirm").onsubmit=async e=>{
    e.preventDefault();const name=$("#cat-delete-name").value;
    if(name!==cat.nome){toast("O nome não corresponde à categoria.",true);return;}
    const button=$("#cat-delete-submit");button.disabled=true;
    try{
      const exported=await optionalBackupBeforeDeletion($("#cat-delete-backup").checked,"backup-antes-de-excluir-categoria");
      await api("/api/admin/category","POST",{acao:"excluir",id,confirmacao:name});
      await adminReload();closeModal();adminBuild();toast("Categoria e materiais excluídos."+(exported?" Backup baixado.":""));
    }catch(error){toast(error.message,true);button.disabled=false;}
  };
}
/* Filamentos: cores e estoque próprios, com reservas via componente vinculado. */
const FILAMENT_PALETTE=[
  ["Preto","#24272C"],["Branco","#F4F5F1"],["Vermelho","#D83741"],
  ["Azul","#2A69D6"],["Verde","#2EAC6C"],["Amarelo","#F5D442"],
  ["Laranja","#F28C28"],["Rosa","#F18BC0"],["Roxo","#854CBF"],
  ["Cinza","#959CA6"],["Marrom","#895F47"],["Dourado","#CDA84B"]
];
function adminFilaments(root){
  const list=state.admin.filamentos||[];
  const category=(state.admin.categorias||[]).find(x=>x.nome==="Filamentos");
  root.innerHTML='<section class="admin-panel"><div class="admin-section-head"><div><h2>Filamentos</h2><p>Organize cores, quantidades e autorizações. A liberação da categoria inteira fica na aba Categorias.</p></div>'+
    '<div class="buttons"><button class="primary-button" id="filament-add" type="button">'+iconSvg("plus",16)+' Adicionar cor</button></div></div>'+
    '<div class="filament-admin-grid">'+(list.length?list.map(x=>
    '<div class="filament-admin-card">'+
      '<span class="filament-color-dot" style="background:'+attr(x.hexadecimal)+'" aria-hidden="true"></span>'+
      '<div class="filament-admin-label"><strong>'+esc(x.cor)+'</strong><small>Estoque: <b>'+Number(x.quantidade)+'</b> · Em uso: '+Number(x.em_uso||0)+' · Disponíveis: '+Math.max(0,Number(x.quantidade)-Number(x.em_uso||0))+'</small><small>'+(Number(x.visivel_visitante)===0?'Só PETianes':'Todos')+'</small>'+
      loanAudienceSelect("filament",x.id,Number(x.permitir_petianos)===1,Number(x.permitir_visitantes)===1)+
      (Number(category?.permitir_petianos)!==1||Number(category?.permitir_visitantes)!==1?'<small class="loan-audience-hint">A categoria Filamentos também precisa permitir</small>':'')+'</div>'+
      '<div class="filament-admin-buttons"><button type="button" class="square-action" aria-label="Editar '+attr(x.cor)+'" title="Editar" data-filament-edit="'+x.id+'">'+iconSvg("edit")+'</button>'+
      '<button type="button" class="square-action danger" aria-label="Excluir '+attr(x.cor)+'" title="Excluir" data-filament-delete="'+x.id+'">'+iconSvg("trash")+'</button></div></div>').join(""):
      '<div class="empty-state">Nenhuma cor cadastrada. Adicione a primeira cor de filamento.</div>')+'</div></section>';
  $("#filament-add").onclick=()=>filamentEditor();
  $$('[data-loan-audience="filament"]',root).forEach(input=>input.onchange=async()=>{
    const color=list.find(x=>Number(x.id)===Number(input.dataset.loanId));if(!color)return;
    const previous=audienceValue(Number(color.permitir_petianos)===1,Number(color.permitir_visitantes)===1);
    input.disabled=true;
    try{
      await api("/api/admin/filaments","POST",{acao:"emprestimos",id:color.id,...audiencePayload(input.value)});
      await adminReload();adminBuild();toast("Permissão desta cor atualizada.");
    }catch(error){input.value=previous;input.disabled=false;toast(error.message,true);}
  });
  $$("[data-filament-edit]",root).forEach(b=>b.onclick=()=>filamentEditor(Number(b.dataset.filamentEdit)));
  $$("[data-filament-delete]",root).forEach(b=>b.onclick=()=>deleteFilament(Number(b.dataset.filamentDelete)));
}
function filamentEditor(id){
  const color=(state.admin.filamentos||[]).find(x=>x.id===id);
  const selected=color?.hexadecimal||"#2A69D6";
  openModal(color?"Editar filamento":"Adicionar cor de filamento","Cor, estoque e permissões por perfil.",
    '<form id="filament-form" class="modal-main">'+
    '<div class="filament-palette">'+FILAMENT_PALETTE.map(([name,hex])=>
      '<button type="button" class="filament-preset" style="--sample:'+hex+'" data-filament-choice="'+attr(name)+'" data-hex="'+hex+'" aria-label="Escolher '+attr(name)+'" title="'+attr(name)+'"><span></span></button>').join("")+'</div>'+
    '<div class="field-grid"><div class="field"><label for="filament-name">Cor</label><input id="filament-name" maxlength="55" required value="'+attr(color?.cor||"")+'" placeholder="Ex.: Azul royal"></div>'+
    '<div class="field"><label for="filament-hex">Escolher tonalidade</label><input type="color" id="filament-hex" value="'+selected+'"></div></div>'+
    '<div class="field"><label for="filament-quantity">Quantidade de rolos</label><div class="stepper"><button type="button" class="step" data-target="filament-quantity" data-delta="-1">−</button><input type="number" id="filament-quantity" value="'+Number(color?.quantidade||0)+'" min="0" max="1000000" required><button type="button" class="step" data-target="filament-quantity" data-delta="1">+</button></div></div>'+loanAudienceSelect("filament-form",0,color?Number(color.permitir_petianos)===1:true,color?Number(color.permitir_visitantes)===1:true)+
    '<p class="hint">A visibilidade acompanha a permissão: Visitantes aparece para todos; PETianes fica restrita aos integrantes. A categoria Filamentos também deve estar visível.</p>'+
    '<div class="modal-footer" style="border:0;padding:16px 0 0"><button class="secondary-button" id="filament-cancel" type="button">Cancelar</button><button class="primary-button" type="submit" id="filament-save">Salvar</button></div></form>');
  $$("[data-filament-choice]").forEach(b=>b.onclick=()=>{
    $("#filament-name").value=b.dataset.filamentChoice;$("#filament-hex").value=b.dataset.hex;
  });
  $$(".step").forEach(b=>b.onclick=()=>stepNumber(b.dataset.target,Number(b.dataset.delta)));
  $("#filament-cancel").onclick=()=>{closeModal();adminBuild();};
  $("#filament-form").onsubmit=async e=>{
    e.preventDefault();
    const btn=$("#filament-save");btn.disabled=true;btn.textContent="Salvando…";
    try{
      await api("/api/admin/filaments","POST",{acao:color?"editar":"criar",id:color?.id,cor:$("#filament-name").value,hexadecimal:$("#filament-hex").value,quantidade:Number($("#filament-quantity").value),...audiencePayload($('[data-loan-audience="filament-form"]').value)});
      await adminReload();closeModal();adminBuild();toast("Filamento salvo.");
    }catch(e){toast(e.message,true);btn.disabled=false;btn.textContent="Salvar";}
  };
}
async function deleteFilament(id){
  const x=(state.admin.filamentos||[]).find(x=>x.id===id);if(!x)return;
  if(!await niceModalConfirm("Excluir esta cor?","Excluir "+x.cor+" do inventário de filamentos?","Excluir",true))return;
  try{await api("/api/admin/filaments","POST",{acao:"excluir",id});await adminReload();adminBuild();toast("Cor excluída.");}
  catch(e){toast(e.message,true);}
}


/* Editor de materiais e configurações do painel renovado. */
/* Busca inteligente por tipo: sugere, mas nunca aplica mudanças sem confirmação. */
function materialFamilyHint(name){
  const n=String(name||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
  if(/^alcalina\b/.test(n))return "Alcalina";
  if(/^recarreg/.test(n))return "Recarregáveis";
  if(/^bateria\b/.test(n))return "Baterias";
  if(/^resistor\b/.test(n))return "Resistores";
  if(/^capacit/.test(n))return "Capacitores";
  if(/^led\b/.test(n))return "LEDs";
  if(/^interruptor\b/.test(n))return "Interruptores";
  if(/^placas? protoboard/.test(n))return "Protoboards";
  if(/^kit jumper/.test(n))return "Kit jumper";
  if(/^suporte para bateria|^suporte para 6 pilhas/.test(n))return "Suportes para baterias";
  if(/motor/.test(n))return "Motores";
  if(/^roda\b/.test(n))return "Rodas";
  if(/^sensor\b|^modulo sensor/.test(n))return "Sensores";
  if(/^fonte\b/.test(n))return "Fontes";
  if(/^carregador/.test(n))return "Carregadores";
  if(/^joysti/.test(n))return "Joysticks";
  if(/^modulo de alimenta/.test(n))return "Módulos de alimentação";
  if(/^arduino\b/.test(n))return "Arduino";
  if(/^esp\s*32\b|^esp32\b/.test(n))return "ESP32";
  if(/^ponte h\b/.test(n))return "Pontes H";
  if(/^toalha\b/.test(n))return "Toalhas";
  if(/^cola\b/.test(n))return "Colas";
  // Dispositivos com patrimônio individual não são agrupados automaticamente.
  if(/^tablet\b/.test(n))return "Tablets";
  if(/^notebook\b/.test(n))return "Notebooks";
  const first=n.match(/^[a-z]{4,}/)?.[0]||"";
  return first?first[0].toUpperCase()+first.slice(1):"Outros";
}
function bulkVisibilityState(item){
  const category=state.admin?.categorias?.find(c=>String(c.id)===String(item.categoria_id));
  const categoryRestricted=Boolean(category&&Number(category.visivel_visitante)===0);
  const itemRestricted=Number(item.visivel_visitante)===0;
  return {categoryRestricted,itemRestricted,restricted:categoryRestricted||itemRestricted};
}
function materialPickerRows(items,selected,term="",withPhotos=false,showVisibility=false,targetGroup=""){
  const search=term.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
  // Seleções continuam no topo, inclusive quando a busca deixa de corresponder ao nome.
  const available=items.filter(x=>selected.has(x.id)||!search||[x.nome,x.grupo_variacoes,x.identificacao].some(s=>
    String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().includes(search)));
  const matched=items.filter(x=>!search||[x.nome,x.grupo_variacoes,x.identificacao].some(s=>
    String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().includes(search)));
  const shown=[...available].sort((a,b)=>Number(selected.has(b.id))-Number(selected.has(a.id))||
    a.nome.localeCompare(b.nome,"pt-BR",{sensitivity:"base"}));
  const selectedCount=shown.filter(x=>selected.has(x.id)).length;
  return {visible:matched,html:shown.slice(0,Math.max(160,selectedCount)).map(x=>{
    const status=showVisibility?bulkVisibilityState(x):null;
    const label=status?(status.categoryRestricted?
      '<span class="bulk-visibility-badge restricted category-locked">🔒 Só PETianes · categoria restrita</span>':
      status.itemRestricted?
      '<span class="bulk-visibility-badge restricted">✓ Só PETianes</span>':
      '<span class="bulk-visibility-badge public">🌐 Visível para todos</span>'):"";
    const info='<span class="bulk-row-details"><strong>'+esc(x.nome)+'</strong><small>'+esc(nameCategory(x.categoria_id))+
      (x.grupo_variacoes?' · '+esc(x.grupo_variacoes):"")+
      (!showVisibility&&Number(x.visivel_visitante)===0?' · Só PETianes':'')+'</small>'+label+'</span>';
    if(!withPhotos)return '<label class="admin-bulk-row '+(showVisibility?'bulk-visibility-row ':'')+(selected.has(x.id)?'is-selected':'')+'">'+
      '<input type="checkbox" aria-label="Selecionar '+attr(x.nome)+' para alterar" data-bulk-id="'+x.id+'" '+(selected.has(x.id)?'checked':'')+'>'+info+'</label>';
    const hasCustomPhoto=/^data:image\//i.test(String(x.imagem||""));
    const alreadyLinked=Boolean(x.grupo_variacoes)&&String(x.grupo_variacoes).trim().toLocaleLowerCase("pt-BR")===String(targetGroup).trim().toLocaleLowerCase("pt-BR");
    return '<div class="admin-bulk-row variant-photo-row '+(selected.has(x.id)?'is-selected ':'')+(alreadyLinked?'is-linked':'')+'">'+
      '<label class="variant-photo-select"><input type="checkbox" data-bulk-id="'+x.id+'" aria-label="Incluir '+attr(x.nome)+' na seleção da família" '+(selected.has(x.id)?'checked':'')+'>'+
      '<img class="variant-photo-thumb" src="'+attr(itemImage(x))+'" alt="Imagem de '+attr(x.nome)+'">'+
      '<span class="bulk-row-details"><strong>'+esc(x.nome)+'</strong><small>'+esc(nameCategory(x.categoria_id))+
      (x.grupo_variacoes?' · Família atual: '+esc(x.grupo_variacoes):' · Sem grupo')+'</small>'+
      (alreadyLinked?'<span class="variant-linked-label is-existing">✓ Já vinculado</span>':selected.has(x.id)?'<span class="variant-linked-label is-pending">✓ Selecionado para vincular</span>':'')+'</span></label>'+
      '<button type="button" class="variant-photo-upload" data-variant-photo="'+x.id+'" aria-label="Enviar foto para '+attr(x.nome)+'">'+
      (hasCustomPhoto?'Trocar foto':'Enviar foto')+'</button>'+
      '<input type="file" accept="image/png,image/jpeg,image/webp" data-variant-file="'+x.id+'" hidden>'+
      '</div>';
  }).join("")||'<div class="empty-state">Nenhum material encontrado.</div>'};
}
function adminMaterialPickerConfig(mode,currentId,requestedGroup=""){
  const all=state.admin.componentes.filter(x=>!isArchived(x) && !(state.admin.categorias.find(cat=>cat.id===x.categoria_id)?.arquivada));
  const selected=new Set(),current=all.find(x=>x.id===currentId);
  const group=requestedGroup||current?.grupo_variacoes||(current?materialFamilyHint(current.nome):"");
  if(mode==="variations"&&group){
    // Já vinculados devem aparecer selecionados antes de qualquer clique.
    const linked=String(group).trim().toLocaleLowerCase("pt-BR");
    for(const item of all){
      if(String(item.grupo_variacoes||"").trim().toLocaleLowerCase("pt-BR")===linked)selected.add(item.id);
    }
  }
  if(current)selected.add(current.id);
  const similar=current?all.filter(x=>x.id!==current.id&&materialFamilyHint(x.nome)===materialFamilyHint(current.nome)):[];
  return {all,selected,current,similar,group,mode};
}
function openBulkVisibility(currentId){
  const model=adminMaterialPickerConfig("visibility",currentId);
  const initial=model.current?.nome.split(/\s+/)[0]||"";
  const categories=state.admin.categorias.filter(c=>!c.arquivada)
    .sort((a,b)=>a.nome.localeCompare(b.nome,"pt-BR"));
  const options=categories.map(c=>{
    const count=model.all.filter(x=>String(x.categoria_id)===String(c.id)).length;
    return '<option value="'+attr(c.id)+'">'+esc(c.nome)+' ('+count+')</option>';
  }).join("");
  openModal("Visibilidade dos materiais","Confira a visibilidade já salva e selecione apenas os itens que deseja alterar.",
    '<div class="modal-main">'+
    '<div class="field"><label for="bulk-search">Buscar materiais</label><input id="bulk-search" placeholder="Ex.: Resistor, Arduino..." value="'+attr(initial)+'"></div>'+
    '<div class="field"><label for="bulk-category">Filtrar por categoria</label>'+
    '<select id="bulk-category"><option value="all">Todas as categorias</option>'+options+'</select></div>'+
    '<div id="bulk-category-status" class="bulk-category-status" role="status"></div>'+
    '<div class="admin-bulk-actions">'+
    '<button class="outline-button small-button" id="bulk-similar" type="button" hidden title="Seleciona outros materiais da mesma família dos itens marcados.">Selecionar semelhantes</button>'+
    '<button class="outline-button small-button" type="button" id="bulk-select-all">Selecionar resultados</button>'+
    '<button class="outline-button small-button" type="button" id="bulk-clear">Desmarcar todos</button></div>'+
    '<p class="selection-count-above" id="bulk-selected-top" role="status" aria-live="polite">0 materiais selecionados</p>'+
    '<div class="admin-bulk-list" id="bulk-list"></div>'+
    '<div class="bulk-selection-footer"><p class="hint" id="bulk-selected-count" role="status" aria-live="polite"></p>'+
    '<small id="bulk-selection-state"></small></div>'+
    '<p id="bulk-category-warning" class="bulk-category-warning" hidden></p>'+
    '<div class="modal-footer" style="border:0;padding:15px 0 0;display:flex;gap:8px;flex-wrap:wrap">'+
    '<button class="outline-button" id="bulk-show-all" type="button">Exibir para todos</button>'+
    '<button class="primary-button" id="bulk-only-members" type="button">Só PETianes</button></div></div>',{size:"wide bulk-visibility-modal"});
  let visible=[];
  const chosen=()=>model.all.filter(x=>model.selected.has(x.id));
  const similarItems=()=>{
    const marked=chosen();
    if(!marked.length)return [];
    const groups=new Set(marked.map(x=>String(x.categoria_id)+"|"+materialFamilyHint(x.nome)));
    return model.all.filter(x=>!model.selected.has(x.id)&&
      groups.has(String(x.categoria_id)+"|"+materialFamilyHint(x.nome)));
  };
  const countSelected=()=>{
    const selectedItems=chosen();
    const restricted=selectedItems.filter(x=>bulkVisibilityState(x).restricted).length;
    const countLabel=model.selected.size+(model.selected.size===1?" material selecionado":" materiais selecionados");
    $("#bulk-selected-count").textContent=countLabel+".";
    $("#bulk-selected-top").textContent=countLabel;
    $("#bulk-selection-state").textContent=selectedItems.length?
      restricted+" já visíveis só para PETianes · "+(selectedItems.length-restricted)+" visíveis para todos.":
      "✓ no quadrado = selecionar para alterar; a etiqueta mostra a visibilidade já salva.";
    const locked=selectedItems.filter(x=>bulkVisibilityState(x).categoryRestricted);
    const warning=$("#bulk-category-warning");
    warning.hidden=!locked.length;
    warning.textContent=locked.length?
      "⚠️ "+locked.length+" material(is) pertence(m) a categoria(s) restrita(s). Para exibi-los a visitantes, libere também a categoria na aba Categorias.":"";
    const suggestions=similarItems(),similar=$("#bulk-similar");
    similar.hidden=!suggestions.length;
    similar.textContent="Selecionar semelhantes ("+suggestions.length+")";
    $("#bulk-show-all").disabled=!selectedItems.length;
    $("#bulk-only-members").disabled=!selectedItems.length;
  };
  const draw=()=>{
    const category=$("#bulk-category").value;
    const byCategory=model.all.filter(x=>category==="all"||String(x.categoria_id)===category);
    const restricted=byCategory.filter(x=>bulkVisibilityState(x).restricted).length;
    const categoryRecord=categories.find(c=>String(c.id)===category);
    const categoryLocked=Boolean(categoryRecord&&Number(categoryRecord.visivel_visitante)===0);
    const categoryLabel=categoryRecord?categoryRecord.nome:"Todos os materiais";
    const summary=$("#bulk-category-status");
    summary.innerHTML='<strong>'+(categoryLocked?'🔒 ':'')+esc(categoryLabel)+': '+restricted+'/'+byCategory.length+' só PETianes</strong>'+
      '<small>'+((byCategory.length-restricted)===0?'Todos os itens já estão restritos.':(byCategory.length-restricted)+' visíveis para todos.')+
      (categoryLocked?' A categoria inteira está restrita.':'')+'</small>';
    summary.classList.toggle("fully-restricted",byCategory.length>0&&restricted===byCategory.length);
    const selectable=model.all.filter(x=>category==="all"||String(x.categoria_id)===category||model.selected.has(x.id));
    const result=materialPickerRows(selectable,model.selected,$("#bulk-search").value,false,true);
    visible=result.visible;
    $("#bulk-list").innerHTML=result.html;
    $$("[data-bulk-id]",$("#bulk-list")).forEach(b=>b.onchange=()=>{
      const id=Number(b.dataset.bulkId);
      if(b.checked)model.selected.add(id);
      else model.selected.delete(id);
      b.closest(".bulk-visibility-row")?.classList.toggle("is-selected",b.checked);
      countSelected();
    });
    countSelected();
  };
  $("#bulk-search").oninput=draw;
  $("#bulk-category").onchange=draw;
  $("#bulk-similar").onclick=()=>{for(const x of similarItems())model.selected.add(x.id);draw();};
  $("#bulk-select-all").onclick=()=>{for(const x of visible)model.selected.add(x.id);draw();};
  $("#bulk-clear").onclick=()=>{model.selected.clear();draw();};
  const save=async show=>{
    const selected=chosen();
    if(!selected.length){toast("Selecione pelo menos um material.",true);return;}
    if(show&&selected.some(x=>bulkVisibilityState(x).categoryRestricted)){
      toast("Há categorias restritas. Libere-as na aba Categorias antes de exibir esses materiais para todos.",true);
      return;
    }
    const changed=selected.filter(x=>Number(x.visivel_visitante)!==(show?1:0));
    if(!changed.length){
      toast("Esses materiais já estão com a visibilidade escolhida. Nenhuma alteração foi feita.");
      return;
    }
    const unchanged=selected.length-changed.length;
    const description=changed.length+" material(is) terão a visibilidade alterada."+
      (unchanged?" "+unchanged+" já possuem essa configuração e não serão modificados.":"")+
      (show?" Visitantes também poderão ver esses materiais.":" Apenas PETianes poderão vê-los.");
    const ok=await niceModalConfirm("Alterar visibilidade de "+changed.length+" materiais?",description,show?"Exibir para todos":"Só PETianes");
    if(!ok)return;
    try{
      const response=await api("/api/admin/visibility","POST",{ids:changed.map(x=>x.id),visivel_visitante:show,responsavel:state.actor||"Admin"});
      await adminReload();closeModal();adminBuild();
      toast((response.alterados??changed.length)+" material(is) atualizado(s).");
    }catch(error){toast(error.message,true);}
  };
  $("#bulk-show-all").onclick=()=>save(true);
  $("#bulk-only-members").onclick=()=>save(false);
  draw();
}
/* Vínculos associam materiais e possuem uma capa própria; não alteram fotos individuais. */
function openVariantLinker(currentId,groupName=""){
  const name=String(groupName||"").trim();
  if(!name){openLinksHub();return;}
  const normalized=value=>String(value||"").normalize("NFD").replace(/\p{M}/gu,"").toLocaleLowerCase("pt-BR").trim();
  const hint=name.toLocaleLowerCase("pt-BR");
  openModal("Vínculo: "+name,"Selecione componentes existentes. Fotos e estoques são editados apenas em Materiais.",
    '<div class="modal-main variant-manager">'+
    '<section class="variant-manager-block linked"><div class="variant-manager-heading"><h3>Já vinculados</h3>'+
      '<strong id="variant-linked-count">0</strong></div><div id="variant-linked-list" class="variant-manager-list"></div></section>'+
    '<section class="variant-manager-block available"><div class="variant-manager-heading"><h3>Adicionar componentes</h3></div>'+
      '<div class="field"><label for="variant-search">Buscar materiais</label>'+
      '<input id="variant-search" type="search" placeholder="Digite o nome do componente..." autocomplete="off"></div>'+
      '<div class="variant-select-tools"><button class="outline-button small-button" id="variant-similar" type="button">Sugerir semelhantes</button>'+
      '<button class="outline-button small-button" id="variant-select-results" type="button">Selecionar resultados</button>'+
      '<button class="outline-button small-button" id="variant-clear" type="button">Desmarcar todos</button></div>'+
      '<p class="selection-count-above" id="variant-selected-count" role="status" aria-live="polite">0 materiais selecionados</p>'+
      '<div id="variant-available-list" class="variant-manager-list"></div></section>'+
    '<div class="modal-footer variant-manager-actions">'+
      '<button class="outline-button" type="button" id="variant-back">Voltar aos vínculos</button>'+
      '<button class="primary-button" type="button" id="variant-link-selected" disabled>Vincular selecionados (0)</button></div></div>',{size:"wide"});
  let items=[],visible=[],saving=false;
  const selected=new Set();
  const refresh=()=>{
    items=(state.admin.componentes||[]).filter(x=>!isArchived(x)&&
      !state.admin.categorias.some(c=>Number(c.id)===Number(x.categoria_id)&&c.arquivada));
  };
  const current=()=>items.filter(x=>normalized(x.grupo_variacoes)===normalized(name));
  const suggestions=()=>{
    const seed=current()[0]?.nome||name,type=materialFamilyHint(seed);
    return items.filter(x=>normalized(x.grupo_variacoes)!==normalized(name)&&
      ((type!=="Outros"&&materialFamilyHint(x.nome)===type)||
        normalized(x.nome).includes(normalized(name))));
  };
  const draw=()=>{
    const linked=current().sort((a,b)=>a.nome.localeCompare(b.nome,"pt-BR",{sensitivity:"base"}));
    $("#variant-linked-count").textContent=String(linked.length);
    $("#variant-linked-list").innerHTML=linked.length?linked.map(x=>
      '<div class="variant-manager-row"><div class="variant-manager-photo">'+thumb(x)+'</div>'+
      '<div class="variant-manager-description"><strong>'+esc(x.nome)+'</strong>'+
      '<small>'+x.quantidade+' un. · '+x.em_uso+' em uso · '+stock(x)+' disponível</small></div>'+
      '<button class="outline-button small-button" type="button" data-variant-remove="'+x.id+'">Retirar</button></div>'
    ).join(""):'<div class="variant-manager-empty">Grupo vazio. Busque um material para vincular.</div>';
    const term=$("#variant-search").value.trim();
    const unlinked=items.filter(x=>!linked.some(l=>l.id===x.id));
    visible=unlinked.filter(x=>!term||[x.nome,x.identificacao].some(v=>matchesCatalogSearch(v,term)))
      .sort((a,b)=>a.nome.localeCompare(b.nome,"pt-BR",{sensitivity:"base"}));
    // Mostra sempre os marcados primeiro, mesmo que não correspondam à pesquisa atual.
    // Limita somente os não marcados; nenhum item selecionado fica escondido.
    const selectedItems=unlinked.filter(x=>selected.has(x.id))
      .sort((a,b)=>a.nome.localeCompare(b.nome,"pt-BR",{sensitivity:"base"}));
    const unselected=visible.filter(x=>!selected.has(x.id)).slice(0,60);
    const shown=[...selectedItems,...unselected];
    $("#variant-available-list").innerHTML=shown.length?shown.map(x=>
      '<label class="variant-manager-row variant-candidate '+(selected.has(x.id)?'is-selected':'')+'">'+
      '<input type="checkbox" data-variant-select="'+x.id+'" '+(selected.has(x.id)?'checked':'')+'>'+
      '<div class="variant-manager-photo">'+thumb(x)+'</div>'+
      '<div class="variant-manager-description"><strong>'+esc(x.nome)+'</strong>'+
      '<small>'+esc(nameCategory(x.categoria_id))+' · '+x.quantidade+' un.'+
        (x.grupo_variacoes?' · Vínculo atual: '+esc(x.grupo_variacoes):' · Sem vínculo')+'</small>'+
      (selected.has(x.id)?'<span class="variant-selected-label">✓ Selecionado</span>':'')+'</div></label>'
    ).join(""):'<div class="variant-manager-empty">Nenhum componente encontrado.</div>';
    $$("[data-variant-select]",$("#variant-available-list")).forEach(box=>box.onchange=()=>{
      const id=Number(box.dataset.variantSelect);
      if(box.checked)selected.add(id);else selected.delete(id);
      draw();
    });
    $$("[data-variant-remove]",$("#variant-linked-list")).forEach(btn=>btn.onclick=async()=>{
      if(saving)return;
      const item=items.find(x=>x.id===Number(btn.dataset.variantRemove));
      if(!item)return;
      saving=true;btn.disabled=true;
      try{
        await api("/api/admin/variations","POST",{ids:[item.id],grupo:"",responsavel:state.actor||"Admin"});
        await adminReload();adminBuild();refresh();draw();
        toast(item.nome+" desvinculado. Estoque preservado.");
      }catch(error){toast(error.message,true);btn.disabled=false;}
      finally{saving=false;}
    });
    updateCount();
  };
  const updateCount=()=>{
    const btn=$("#variant-link-selected");if(!btn)return;
    const quantity=selected.size;
    const label=quantity+(quantity===1?" material selecionado":" materiais selecionados");
    $("#variant-selected-count").textContent=label;
    btn.disabled=saving||!quantity;
    btn.textContent="Vincular selecionados ("+quantity+")";
    const pending=suggestions().filter(x=>!selected.has(x.id)).length;
    const similar=$("#variant-similar");
    similar.disabled=!pending;
    similar.textContent="Selecionar semelhantes ("+pending+")";
  };
  $("#variant-similar").onclick=()=>{
    const candidates=suggestions().filter(x=>!selected.has(x.id));
    for(const x of candidates)selected.add(x.id);
    if(!candidates.length)toast("Nenhum material semelhante encontrado.");
    draw();
  };
  $("#variant-select-results").onclick=()=>{
    for(const x of visible.slice(0,60))selected.add(x.id);
    draw();
  };
  $("#variant-clear").onclick=()=>{selected.clear();draw();};
  $("#variant-search").oninput=draw;
  $("#variant-back").onclick=openLinksHub;
  $("#variant-link-selected").onclick=async()=>{
    if(!selected.size||saving)return;
    const chosen=items.filter(x=>selected.has(x.id)&&normalized(x.grupo_variacoes)!==normalized(name));
    if(!chosen.length){selected.clear();draw();return;}
    const moving=chosen.filter(x=>x.grupo_variacoes);
    if(moving.length){
      const yes=window.confirm(moving.length+" material(is) deixarão o vínculo anterior e passarão para "+name+". Prosseguir?");
      if(!yes)return;
    }
    saving=true;updateCount();
    try{
      await api("/api/admin/variations","POST",{ids:chosen.map(x=>x.id),grupo:name,responsavel:state.actor||"Admin"});
      await adminReload();adminBuild();refresh();selected.clear();draw();
      toast(chosen.length+" componente(s) vinculado(s) a "+name+".");
    }catch(error){toast(error.message,true);}
    finally{saving=false;updateCount();}
  };
  refresh();draw();
}
let adminItemEditorLoading=false;
async function adminItemEditor(id){
  if(adminItemEditorLoading)return;
  adminItemEditorLoading=true;
  try{
    // A lista administrativa é independente do catálogo e inclui categorias vazias.
    const fresh=await api("/api/admin/category");
    if(!Array.isArray(fresh.categorias))throw Error("Lista de categorias inválida.");
    if(!state.admin)return;
    state.admin={...state.admin,categorias:fresh.categorias};
  }catch(error){
    toast("Não foi possível atualizar as categorias: "+error.message,true);
    return;
  }finally{adminItemEditorLoading=false;}
  itemEditor(id);
  const form=$("#item-form");
  if(!form)return;
  if(id){
    const publicControl=$("#i-public");
    if(publicControl){
      const apply=document.createElement("button");
      apply.type="button";apply.className="outline-button small-button";apply.textContent="Aplicar aos semelhantes";
      publicControl.closest(".switch-row")?.insertAdjacentElement("afterend",apply);
      apply.onclick=()=>openBulkVisibility(id);
    }
  }
  let edited=false,saved=false;
  const markDirty=()=>{edited=true};
  form.addEventListener("input",markDirty);
  form.addEventListener("change",markDirty);
  const askDiscard=async()=>{
    if(edited&&!saved&&!await confirmOverEditor())return;
    window.__newVariantGroup="";
    window.__variantReturnGroup="";
    closeModal();
  };
  const baseCancel=$("#i-cancel");
  if(baseCancel)baseCancel.onclick=askDiscard;
  form.addEventListener("pet:item-saved",()=>{saved=true});
  const root=$("#modal-root");
  if(root){const close=root.querySelector("[data-close]");if(close)close.onclick=askDiscard;}
  function confirmOverEditor(){
    return new Promise(resolve=>{
      const layer=document.createElement("div");
      layer.className="modal-overlay editor-confirm-layer";
      layer.innerHTML='<section class="modal" role="alertdialog" aria-modal="true" aria-label="Descartar alterações"><header class="modal-header"><h2>Descartar alterações?</h2></header>'+
        '<div class="confirm-body"><p>As mudanças deste material ainda não foram salvas.</p>'+
        '<div class="confirm-actions"><button class="secondary-button" id="keep-editing" type="button">Continuar editando</button>'+
        '<button class="danger-button" id="discard-edits" type="button">Descartar</button></div></div></section>';
      root.appendChild(layer);
      const end=value=>{layer.remove();resolve(value);};
      layer.querySelector("#keep-editing").onclick=()=>end(false);
      layer.querySelector("#discard-edits").onclick=()=>end(true);
      layer.onclick=e=>{if(e.target===layer)end(false);};
    });
  }
}
function adminHelp(root){
  root.innerHTML='<section class="admin-panel help-panel"><div class="admin-section-head"><div><h2>Central de Ajuda</h2><p>Aprenda a utilizar o inventário e consulte o manual técnico de Cloudflare, D1, Gmail e manutenção.</p></div></div>'+
    '<div class="help-panel-actions" style="display:flex;gap:10px;flex-wrap:wrap;margin:12px 0 19px">'+
    '<a class="primary-button" style="text-decoration:none" href="/ajuda/?print=1" target="_blank" rel="noopener">🖨 Imprimir / salvar PDF</a>'+
    '<a class="outline-button" style="text-decoration:none" href="/ajuda/" target="_blank" rel="noopener">Abrir manual completo</a>'+
    '<a class="outline-button" style="text-decoration:none" href="https://github.com/peteducacao/inventario-pet/blob/main/docs/GUIA_TECNICO.md" target="_blank" rel="noopener">Guia técnico no GitHub</a></div>'+
    '<iframe id="admin-help-frame" title="Manual do Inventário PET Educação" src="/ajuda/?embed=1" loading="lazy" style="display:block;width:100%;height:72vh;min-height:580px;border:1px solid #dce7ec;border-radius:15px;background:white"></iframe></section>';
}
function adminSettings(root){
  const cfg=state.admin.configuracoes||{};
  const current=String(cfg.limpeza_reservas||"nunca");
  const settingsToggle=(id,label,explanation,enabled)=>
    '<label class="settings-toggle" for="'+id+'"><span class="settings-toggle-label"><strong>'+esc(label)+'</strong>'+
    (explanation?'<small>'+esc(explanation)+'</small>':'')+'</span>'+
    '<input id="'+id+'" type="checkbox" role="switch" '+(enabled?"checked":"")+'><span class="settings-switch" aria-hidden="true"></span></label>';
  const emailEditor='<section class="admin-panel mail-template-panel">'+
    '<div class="admin-section-head"><div><h2>Textos dos e-mails</h2><p>Personalize assuntos e mensagens. Os dados do empréstimo serão preenchidos automaticamente.</p></div></div>'+
    '<div class="field"><label for="mail-template-type">Tipo de cobrança ou lembrete</label><select id="mail-template-type"><option value="">Carregando modelos…</option></select></div>'+
    '<div class="field"><label for="mail-template-subject">Assunto do e-mail</label><input type="text" maxlength="180" id="mail-template-subject" placeholder="Assunto"></div>'+
    '<div class="field"><label for="mail-template-body">Texto da mensagem</label><textarea id="mail-template-body" maxlength="5000" rows="9" placeholder="Mensagem"></textarea></div>'+
    '<p class="mail-template-help">Use <code>{nome}</code>, <code>{material}</code>, <code>{quantidade}</code>, <code>{prazo}</code>, <code>{registro}</code> e <code>{link}</code> nos textos.</p>'+
    '<div class="mail-template-preview"><strong>Prévia com dados fictícios</strong><p id="mail-template-preview-subject"></p><pre id="mail-template-preview-body"></pre></div>'+
    '<div class="mail-template-actions"><button type="button" class="primary-button" id="mail-template-save">Salvar texto deste modelo</button></div></section>';
  const mailEvents=[["antes","1 dia antes da devolução"],["hoje","No dia da devolução"],["atraso2","2 dias de atraso"],["atraso7","7 dias de atraso"],["manual","Cobrança manual"],["nao_recebido","Entrega não confirmada"]];
  const scheduleEditor='<section class="admin-panel mail-schedule-panel"><div class="admin-section-head"><div><h2>Quando enviar e-mails?</h2>'+
    '<p>Escolha os tipos de mensagem de cada cargo. PETianes e Visitantes têm controles separados. A opção geral do cargo, acima, também precisa estar ativada.</p></div></div>'+
    '<form id="mail-event-form"><div class="mail-schedule-grid">'+
    [["visitante","Visitantes","Solicitam reserva, que precisa ser aprovada e registrada como retirada."],["petiano","PETianes","Retiradas diretas; o cargo fica sem e-mails por padrão."]].map(([tag,label,description])=>
      '<div class="mail-schedule-card"><h3>'+label+'</h3><p>'+description+'</p>'+
      mailEvents.map(([key,label])=>settingsToggle("mail-event-"+tag+"-"+key,label,"",true)).join("")+
      '</div>').join("")+'</div>'+
    '<p class="hint">Os lembretes seguem o prazo registrado. O aviso Entrega não confirmada é preparado ao marcar Não recebido e pode ser desativado por cargo neste painel. O texto é editável abaixo.</p>'+
    '<div class="mail-template-actions"><button type="submit" class="primary-button" id="mail-event-save" disabled>Salvar regras por cargo</button></div></form></section>';
  root.innerHTML='<section class="admin-panel"><div class="admin-section-head"><div><h2>Configurações</h2></div></div>'+
    '<form id="admin-settings-form" class="settings-grid">'+
    '<div class="settings-block"><div class="field"><label for="v2-cleanup">Excluir registros concluídos após</label>'+
    '<select id="v2-cleanup"><option value="nunca">Nunca apagar</option><option value="1min">1 minuto (teste)</option><option value="7">7 dias</option><option value="15">15 dias</option><option value="30">30 dias</option><option value="60">60 dias</option><option value="90">90 dias</option><option value="personalizado">Outro prazo</option></select></div>'+
    '<div id="v2-custom-wrap" class="field" hidden><label for="v2-custom-days">Dias</label><input id="v2-custom-days" type="number" min="1" max="3650" value="'+attr(/^\d+$/.test(current)?current:"45")+'"></div>'+
    '<p>A limpeza por prazo remove devolvidas, recusadas e canceladas. Solicitações pendentes e retiradas em uso permanecem.</p></div>'+
    '<div class="settings-block"><strong>Dados do inventário</strong><p>'+esc(adminLastUpdate())+'</p>'+settingsToggle("v2-demo","Exibir modo de demonstração","Ativa os exemplos visuais do catálogo.",cfg.modo_demo==="sim")+'</div>'+
    '<div class="settings-block settings-gmail-block"><strong>Notificações por Gmail</strong><p>Controle quem recebe cobranças. Os PETianes ficam desativados por padrão.</p>'+
    '<div class="settings-toggle-grid">'+settingsToggle("v2-mail-auto","Lembretes automáticos","Envia conforme os vencimentos registrados.",cfg.avisos_email==="sim")+
    settingsToggle("v2-mail-pet","Notificar PETianes","Somente com prazo e permissão habilitada.",cfg.notificacoes_petianos==="sim")+
    settingsToggle("v2-mail-visitor","Notificar visitantes","Inclui avisos de não recebimento, quando habilitados abaixo.",cfg.notificacoes_visitantes!=="nao")+'</div>'+
    '<div class="mail-template-actions" style="display:flex;gap:8px;flex-wrap:wrap;margin:12px 0">'+
      '<button class="outline-button" type="button" id="v2-mail-prepare">Preparar lembretes agora</button>'+
      '<button class="outline-button" type="button" id="v2-mail-history">Ver fila e histórico de e-mails</button></div>'+
    '</div>'+
    '<div style="grid-column:1/-1"><button class="primary-button" type="submit">Salvar configurações</button></div></form></section>'+
    scheduleEditor+emailEditor+'<section class="admin-panel" id="admin-backup-section"><div class="admin-section-head"><div><h2>Backup e restauração</h2><p>Para recuperar uma cópia JSON, selecione Restaurar arquivo JSON. Atenção: a restauração substitui os dados atuais do inventário, então faça um backup primeiro.</p></div></div>'+
    '<div class="buttons" style="display:flex;gap:10px;flex-wrap:wrap"><button type="button" class="outline-button" id="v2-backup-download">Baixar backup JSON</button>'+
    '<button type="button" class="outline-button" id="v2-backup-import">Restaurar arquivo JSON</button><input id="v2-backup-file" type="file" accept=".json,application/json" hidden>'+
    '<button type="button" class="outline-button" id="v2-run-cleanup">Limpar concluídas vencidas</button>'+
    '<button type="button" class="danger-button" id="v2-reset-reservations">Apagar todos os registros de reservas</button></div>'+
    '<p class="hint">A opção de apagar todos os registros exige confirmação. O download de backup é opcional; a exclusão não é permitida com retiradas ativas ou aprovações antigas não regularizadas.</p></section>';
  const select=$("#v2-cleanup");select.value=["nunca","1min","7","15","30","60","90"].includes(current)?current:"personalizado";
  const update=()=>{$("#v2-custom-wrap").hidden=select.value!=="personalizado";};select.onchange=update;update();
  $("#admin-settings-form").onsubmit=async e=>{
    e.preventDefault();const btn=e.target.querySelector('button[type="submit"]'),days=select.value==="personalizado"?String($("#v2-custom-days").value):select.value;
    btn.disabled=true;
    try{
      await api("/api/admin/settings","POST",{limpeza_reservas:days,modo_demo:$("#v2-demo").checked?"sim":"nao"});
      await api("/api/admin/mail/settings","POST",{avisos_email:$("#v2-mail-auto").checked?"sim":"nao",notificacoes_petianos:$("#v2-mail-pet").checked?"sim":"nao",notificacoes_visitantes:$("#v2-mail-visitor").checked?"sim":"nao"});
      await adminReload();adminBuild();toast("Configurações salvas.");
    }catch(error){toast(error.message,true);btn.disabled=false;}
  };


  // Permissões por tipo e por tag: nenhum envio de e-mail ocorre ao salvar as opções.
  const eventSave=$("#mail-event-save");
  $("#mail-event-form").onsubmit=async event=>{
    event.preventDefault();eventSave.disabled=true;eventSave.textContent="Salvando…";
    const profiles={};
    for(const tag of ["visitante","petiano"]){
      profiles[tag]={};
      for(const [key] of mailEvents)profiles[tag][key]=$("#mail-event-"+tag+"-"+key).checked;
    }
    try{const result=await api("/api/admin/mail/events","POST",{profiles});toast(result.mensagem||"Regras de e-mail atualizadas.");}
    catch(error){toast(error.message,true);}
    finally{eventSave.disabled=false;eventSave.textContent="Salvar regras por cargo";}
  };
  api("/api/admin/mail/events").then(result=>{
    if(!document.contains(root)||UI.adminTab!=="configuracoes")return;
    for(const [tag,settings] of Object.entries(result.profiles||{})){
      for(const [key,value] of Object.entries(settings.eventos||{})){
        const input=$("#mail-event-"+tag+"-"+key);if(input)input.checked=!!value;
      }
    }
    eventSave.disabled=false;
  }).catch(error=>{toast("Não foi possível carregar as regras de e-mail: "+error.message,true);});
  // Editor de modelos: salvar um tipo por vez, mantendo a configuração dos destinatários.
  let mailTemplates=[],templateSelected="",templateChanged=false;
  const typeSelect=$("#mail-template-type"),subjectField=$("#mail-template-subject"),bodyField=$("#mail-template-body");
  const example={nome:"Ana",material:"Arduino Uno",quantidade:"1",prazo:"15/11/2026",registro:"123",link:"https://inventario-pet.pet-educacao.workers.dev"};
  const sampleText=value=>Object.entries(example).reduce((out,[key,content])=>out.split("{"+key+"}").join(content),String(value||""));
  const updateSample=()=>{
    $("#mail-template-preview-subject").textContent=sampleText(subjectField.value);
    $("#mail-template-preview-body").textContent=sampleText(bodyField.value);
  };
  const loadTemplate=event=>{
    const model=mailTemplates.find(item=>item.evento===event);if(!model)return;
    templateSelected=event;typeSelect.value=event;subjectField.value=model.assunto;bodyField.value=model.mensagem;
    templateChanged=false;updateSample();
  };
  [subjectField,bodyField].forEach(field=>field.addEventListener("input",()=>{templateChanged=true;updateSample();}));
  typeSelect.onchange=()=>{
    const requested=typeSelect.value;
    if(templateChanged&&!window.confirm("As alterações deste modelo não foram salvas. Deseja descartá-las?")){
      typeSelect.value=templateSelected;return;
    }
    loadTemplate(requested);
  };
  $("#mail-template-save").onclick=async()=>{
    const button=$("#mail-template-save");button.disabled=true;button.textContent="Salvando modelo…";
    try{
      await api("/api/admin/mail/templates","POST",{evento:templateSelected,assunto:subjectField.value,mensagem:bodyField.value});
      const model=mailTemplates.find(x=>x.evento===templateSelected);
      if(model){model.assunto=subjectField.value.trim();model.mensagem=bodyField.value.trim();}
      templateChanged=false;toast("Modelo de e-mail salvo.");
    }catch(error){toast(error.message,true);}
    finally{button.disabled=false;button.textContent="Salvar texto deste modelo";}
  };
  api("/api/admin/mail/templates").then(result=>{
    if(!document.contains(root)||UI.adminTab!=="configuracoes")return;
    mailTemplates=result.templates||[];
    typeSelect.innerHTML=mailTemplates.map(x=>'<option value="'+attr(x.evento)+'">'+esc(x.nome)+'</option>').join("");
    if(mailTemplates.length)loadTemplate(mailTemplates[0].evento);
  }).catch(error=>{if(document.contains(root))typeSelect.innerHTML='<option value="">'+esc(error.message)+'</option>';toast("Não foi possível carregar os modelos de e-mail.",true);});
  $("#v2-mail-prepare").onclick=async()=>{
    try{
      const r=await api("/api/admin/mail/prepare","POST",{});
      toast("Lembretes verificados: "+r.verificados+". Novos e-mails na fila: "+r.enfileirados+".");
    }catch(e){toast("Falha ao preparar lembretes: "+e.message,true);}
  };
  $("#v2-mail-history").onclick=async()=>{
    try{
      const result=await api("/api/admin/mail/log?historico=1");
      const items=result.items||[];
      const active=items.filter(x=>x.situacao==="pendente"||x.situacao==="processando");
      const past=items.filter(x=>!["pendente","processando"].includes(x.situacao));
      const record=x=>'<div class="admin-list-row"><div class="main-info"><strong>#'+x.id+' · '+esc(x.assunto)+'</strong><small>'+esc(x.destinatario)+' · '+esc(x.situacao)+' · '+esc(fmt(x.enviado_em||x.criado_em))+(x.ultimo_erro?' · Erro: '+esc(x.ultimo_erro):"")+'</small></div>'+(x.situacao==="erro"?'<button type="button" class="outline-button small-button" data-mail-retry="'+x.id+'">Reenviar</button>':"")+'</div>';
      const body='<div class="modal-main"><p class="notice">Integração Gmail: '+(result.configurado?"Chave configurada no Worker":"Chave ainda não configurada")+'. Mensagens colocadas na fila aparecem no histórico; a entrega à caixa de entrada depende do Gmail.</p>'+
        '<h3>Fila atual ('+active.length+')</h3><div class="admin-list">'+(active.length?active.map(record).join(""):'<div class="empty-state">Nenhum e-mail aguardando envio.</div>')+'</div>'+
        '<h3>Histórico recente ('+past.length+')</h3><div class="admin-list">'+(past.length?past.map(record).join(""):'<div class="empty-state">Nenhum envio finalizado ou com erro no histórico recente.</div>')+'</div></div>';
      openModal("Fila e histórico do Gmail","Inclui mensagens enviadas, canceladas e com falhas.",body,{size:"wide"});
      document.querySelectorAll("[data-mail-retry]").forEach(button=>button.onclick=async()=>{
        button.disabled=true;
        try{
          await api("/api/admin/mail/retry","POST",{id:Number(button.dataset.mailRetry)});
          toast("Reenvio colocado na fila.");
          $("#v2-mail-history").click();
        }catch(error){toast(error.message,true);button.disabled=false;}
      });
    }catch(e){toast(e.message,true);}
  };
  $("#v2-backup-download").onclick=async()=>{try{const result=await api("/api/admin/backup");saveDownload("backup-inventario-pet-"+localDate()+".json",JSON.stringify(result,null,2));toast("Backup preparado.");}catch(e){toast(e.message,true);}};
  $("#v2-backup-import").onclick=()=>$("#v2-backup-file").click();
  $("#v2-backup-file").onchange=async e=>{
    const file=e.target.files?.[0];if(!file)return;
    if(file.size>30000000){toast("Backup acima do limite de 30 MB.",true);return;}
    if(!await niceModalConfirm("Restaurar backup?","Esta operação substituirá dados e pode afetar reservas e usuários. Faça um backup antes de continuar.","Restaurar",true))return;
    try{
      const result=JSON.parse(await file.text());
      await api("/api/admin/restore","POST",result);await adminReload();await refreshFilaments();adminBuild();toast("Backup restaurado.");
    }catch(error){toast(error.message,true);}
  };
  $("#v2-reset-reservations").onclick=()=>{
    const active=(state.admin?.reservas||[]).filter(r=>["retirada","aprovada"].includes(r.status));
    if(active.length){
      openModal("Há empréstimos ativos","Proteção do estoque",'<div class="modal-main"><p class="notice warning">Existem '+active.length+' retiradas ativas ou aprovações antigas. Registre a devolução/regularize cada uma antes de apagar todos os registros. Nenhum registro foi excluído.</p><button type="button" class="outline-button" id="reset-reservations-close">Entendi</button></div>');
      $("#reset-reservations-close").onclick=closeModal;
      return;
    }
    openModal("Apagar TODO o histórico de reservas","Operação irreversível após a confirmação",
      '<form id="reset-reservations-form" class="modal-main">'+
      '<p class="notice warning"><strong>Atenção:</strong> todos os registros de reservas, inclusive pendentes e concluídos, serão apagados. As cobranças pendentes relacionadas serão canceladas. O inventário, os usuários e o histórico administrativo serão preservados.</p>'+
      deletionBackupChoice("reset-reservations-backup")+
      '<div class="modal-footer"><button type="button" class="outline-button" id="reset-reservations-cancel">Cancelar</button><button class="danger-button" type="submit" id="reset-reservations-submit">Apagar registros</button></div></form>');
    $("#reset-reservations-cancel").onclick=closeModal;
    $("#reset-reservations-form").onsubmit=async e=>{
      e.preventDefault();
      const btn=$("#reset-reservations-submit"),download=$("#reset-reservations-backup").checked;
      btn.disabled=true;btn.textContent=download?"Preparando backup…":"Excluindo registros…";
      try{
        const exported=await optionalBackupBeforeDeletion(download,"backup-antes-de-limpar-reservas");
        btn.textContent="Excluindo registros…";
        const result=await api("/api/admin/reservations/reset","POST",{confirmar:true});
        await adminReload();closeModal();adminBuild();toast(result.removidos+" registro(s) de reserva apagado(s)."+(exported?" Backup baixado.":""));
      }catch(error){toast(error.message,true);btn.disabled=false;btn.textContent="Apagar registros";}
    };
  };
  $("#v2-run-cleanup").onclick=async()=>{
    if(!await niceModalConfirm("Limpar registros concluídos?","Excluir os registros devolvidos, recusados e cancelados que já atingiram o prazo definido? Reservas pendentes e retiradas ativas serão preservadas.","Limpar",true))return;
    try{const result=await api("/api/admin/cleanup","POST",{});await adminReload();adminBuild();toast(result.removidas+" registro(s) removido(s).");}catch(error){toast(error.message,true);}
  };
}

/* Entrada administrativa sempre recuperável, sem carregamento infinito. */
function renderAdminAccess(message=""){
  const standalone=document.body.dataset.adminRoute==="true";
  const form='<form class="modal-main" id="v2-admin-login">'+
    '<div class="field"><label for="v2-admin-password">Senha</label>'+
    '<div class="password-input-wrap"><input type="password" id="v2-admin-password" autocomplete="current-password" required placeholder="Digite a senha">'+
    '<button type="button" id="v2-admin-show-password" class="show-password" aria-pressed="false">Mostrar</button></div></div>'+
    (message?'<p class="admin-access-notice" role="status">'+esc(message)+'</p>':"")+
    '<button type="submit" class="primary-button" style="width:100%;min-height:49px" id="v2-admin-submit">Entrar no Admin</button>'+
    (standalone?'<div class="admin-access-links"><a href="/">Voltar ao inventário</a>'+
      '<button type="button" id="v2-admin-retry">Tentar novamente</button></div>':"")+'</form>';
  if(standalone){
    const stage=$("#admin-stage");
    stage.classList.remove("admin-loading");
    stage.hidden=false;
    document.body.classList.add("admin-mode");
    stage.innerHTML='<main class="admin-access-shell"><section class="admin-access-card">'+
      '<div class="admin-access-symbol">'+iconSvg("box",30)+'</div>'+
      '<h1>Admin</h1><p>Acesso ao inventário do PET Educação</p>'+
      form+'</section></main>';
  }else{
    openModal("Admin","Entre com a senha para acessar o inventário.",form);
  }
  const pwd=$("#v2-admin-password"),toggle=$("#v2-admin-show-password");
  toggle.onclick=()=>{
    const show=pwd.type==="password";
    pwd.type=show?"text":"password";toggle.textContent=show?"Ocultar":"Mostrar";
    toggle.setAttribute("aria-pressed",String(show));
  };
  if(standalone)$("#v2-admin-retry").onclick=()=>openAdmin();
  $("#v2-admin-login").onsubmit=async e=>{
    e.preventDefault();
    const button=$("#v2-admin-submit");
    button.disabled=true;button.textContent="Entrando…";
    try{
      await api("/api/login","POST",{senha:pwd.value});
      await adminReload();
      adminModal();
      toast("Acesso administrativo autorizado.");
    }catch(error){
      const notice=$("#v2-admin-login .admin-access-notice");
      if(notice){notice.textContent=error.message;}
      else{
        const p=document.createElement("p");p.className="admin-access-notice";
        p.setAttribute("role","alert");p.textContent=error.message;
        button.before(p);
      }
      button.disabled=false;button.textContent="Entrar no Admin";
    }
  };
}
async function openAdmin(){
  // Não exibir login até confirmar se a sessão administrativa continua válida.
  const standalone=document.body.dataset.adminRoute==="true";
  if(standalone){
    const stage=$("#admin-stage");
    stage.hidden=false;
    stage.classList.add("admin-loading");
    document.body.classList.add("admin-mode");
    stage.innerHTML='<div class="admin-entry-message" role="status"><strong>Carregando Admin…</strong><span>Verificando sua sessão.</span></div>';
  }
  try{
    await adminReload();
    adminModal();
  }catch(error){
    state.admin=null;
    const unauthorized=/painel|401|autoriz/i.test(error.message);
    renderAdminAccess(unauthorized?"":"Não foi possível verificar sua sessão: "+error.message);
  }
}
setupFinalPublic();
if(document.body.dataset.adminRoute==="true")openAdmin();
