// Dados aproximados da conexão; nunca usar localização enviada no formulário ou GPS.
export function passwordSecurityMessage(req, app, action, site, date=new Date()){
  const clean=v=>String(v??"").replace(/[\u0000-\u001f\u007f]/g," ").trim().slice(0,100);
  const cf=req.cf||{};
  const location=[cf.city,cf.region,cf.country].map(clean).filter(Boolean);
  const ua=String(req.headers.get("user-agent")||"");
  const os=/Android/i.test(ua)?"Android":/iPhone|iPad|iPod/i.test(ua)?"iOS/iPadOS":/Windows/i.test(ua)?"Windows":/Macintosh|Mac OS/i.test(ua)?"macOS":/Linux/i.test(ua)?"Linux":"Não identificado";
  const browser=/Edg(?:A|iOS)?\//i.test(ua)?"Edge":/OPR\/|Opera/i.test(ua)?"Opera":/SamsungBrowser/i.test(ua)?"Samsung Internet":/Firefox|FxiOS/i.test(ua)?"Firefox":/Chrome|CriOS/i.test(ua)?"Chrome":/Safari/i.test(ua)?"Safari":"Navegador não identificado";
  const time=new Intl.DateTimeFormat("pt-BR",{timeZone:"America/Maceio",dateStyle:"short",timeStyle:"short"}).format(date);
  return ["Alerta de segurança — "+app,"",action,"","Data e horário: "+time+" (horário de Brasília)","Localização aproximada da conexão: "+(location.length?[...new Set(location)].join(", "):"Não disponível"),"Dispositivo/navegador informado: "+os+" — "+browser,"","Se foi você, nenhuma ação é necessária.","Se não foi você, acesse o endereço oficial abaixo, redefina sua senha e entre em contato imediatamente com a administração do PET Educação.",site,"","A localização é estimada pela rede e pode ser imprecisa. O dispositivo é informado pelo navegador. Nunca compartilhe senhas ou códigos de recuperação.","Mensagem automática de segurança."].join("\n");
}
