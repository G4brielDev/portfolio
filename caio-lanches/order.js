/* Caio Lanches — protocolo de pedido CL2 compacto (compartilhado site/app).
   Mensagem legível + linha curta CL2 no final; CL1 antigo só p/ compatibilidade.
   Funciona no navegador (window.CaioOrder) e no Node (module.exports) para testes.
   Dinheiro sempre em centavos inteiros. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CaioOrder = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function fmtBRL(centavos) {
    var v = (centavos / 100).toFixed(2).replace('.', ',');
    return 'R$ ' + v.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  }

  var ID_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  function genOrderId(rand) {
    var r = rand || Math.random, s = '';
    for (var i = 0; i < 6; i++) s += ID_CHARS[Math.floor(r() * ID_CHARS.length)];
    return 'CL-' + s;
  }

  function normalizePhone(raw) {
    var d = String(raw || '').replace(/\D/g, '');
    if (d.length === 10 || d.length === 11) d = '55' + d;
    return d;
  }

  function b64urlEncodeUtf8(str) {
    var b64;
    if (typeof Buffer !== 'undefined') b64 = Buffer.from(str, 'utf8').toString('base64');
    else b64 = btoa(unescape(encodeURIComponent(str)));
    return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function b64urlDecodeUtf8(s) {
    var b64 = s.replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4) b64 += '=';
    if (typeof Buffer !== 'undefined') return Buffer.from(b64, 'base64').toString('utf8');
    return decodeURIComponent(escape(atob(b64)));
  }

  /* input: {items:[{nome,qtd,preco_centavos,obs}], fee (centavos|null), pay,
             change (centavos|null), name, phone, addr:{rua,num,bairro,comp,ref},
             note, id?, ts?}  — id/ts injetáveis p/ teste e idempotência. */
  function buildOrder(input) {
    var items = (input.items || []).filter(function (i) { return i.qtd > 0; }).map(function (i) {
      return { n: String(i.nome), q: i.qtd | 0, p: i.preco_centavos | 0, o: String(i.obs || '').trim() };
    });
    var sub = items.reduce(function (a, i) { return a + i.q * i.p; }, 0);
    var fee = (input.fee === null || input.fee === undefined) ? null : (input.fee | 0);
    var order = {
      v: 1,
      id: input.id || genOrderId(input.rand),
      ts: input.ts || Date.now(),
      items: items,
      sub: sub,
      fee: fee,
      total: sub + (fee || 0),
      pay: input.pay,
      change: input.pay === 'dinheiro' && input.change ? (input.change | 0) : null,
      name: String(input.name || '').trim(),
      phone: normalizePhone(input.phone),
      addr: {
        rua: String((input.addr || {}).rua || '').trim(),
        num: String((input.addr || {}).num || '').trim(),
        bairro: String((input.addr || {}).bairro || '').trim(),
        comp: String((input.addr || {}).comp || '').trim(),
        ref: String((input.addr || {}).ref || '').trim()
      },
      note: String(input.note || '').trim()
    };
    return order;
  }

  function encodeCL1(order) { return 'CL1:' + b64urlEncodeUtf8(JSON.stringify(order)); }
  /* CL2 compacto: CL2:<id>|<qtd>x<nome>@<centavos>[~<obs>]|F<taxa ou ->|T<total>|P<pagamento>|C<troco ou ->
     Nome/obs com encodeURIComponent. Nome/telefone/endereço vão só nas linhas legíveis. */
  function encodeCL2(order) {
    var partes = ['CL2:' + order.id];
    order.items.forEach(function (i) {
      var t = i.q + 'x' + encodeURIComponent(i.n) + '@' + i.p;
      if (i.o) t += '~' + encodeURIComponent(i.o);
      partes.push(t);
    });
    partes.push('F' + (order.fee === null ? '-' : order.fee));
    partes.push('T' + order.total);
    partes.push('P' + order.pay);
    partes.push('C' + (order.change ? order.change : '-'));
    return partes.join('|');
  }
  function decodeCL2(line) {
    var s = String(line).trim();
    if (s.indexOf('CL2:') !== 0) throw new Error('Linha CL2 inválida');
    var partes = s.slice(4).split('|');
    var out = { id: partes[0], items: [] };
    partes.slice(1).forEach(function (t) {
      var m;
      if ((m = t.match(/^(\d+)x(.+)@(\d+)(?:~(.*))?$/))) {
        out.items.push({ n: decodeURIComponent(m[2]), q: +m[1], p: +m[3], o: m[4] ? decodeURIComponent(m[4]) : '' });
      } else if (t[0] === 'F') out.fee = t === 'F-' ? null : +t.slice(1);
      else if (t[0] === 'T') out.total = +t.slice(1);
      else if (t[0] === 'P') out.pay = t.slice(1);
      else if (t[0] === 'C') out.change = t === 'C-' ? null : +t.slice(1);
    });
    out.sub = out.items.reduce(function (a, i) { return a + i.q * i.p; }, 0);
    return out;
  }
  function decodeCL1(line) {
    var s = String(line).trim();
    if (s.indexOf('CL1:') !== 0) throw new Error('Linha CL1 inválida');
    return JSON.parse(b64urlDecodeUtf8(s.slice(4)));
  }

  var PAY_LABEL = { pix: 'Pix', cartao: 'Cartão na entrega', dinheiro: 'Dinheiro', debito: 'Débito na maquininha', credito: 'Crédito na maquininha', vale: 'Vale refeição/alimentação' };

  function buildMessage(order) {
    var L = [];
    L.push('*Novo pedido — CAIO LANCHES & Hamburgueria Artesanal*');
    L.push('Código do pedido: ' + order.id);
    L.push('');
    L.push('Nome: ' + order.name);
    L.push('Telefone: ' + order.phone);
    L.push('');
    L.push('*Itens:*');
    order.items.forEach(function (i) {
      L.push(i.q + 'x ' + i.n + ' — ' + fmtBRL(i.q * i.p));
      if (i.o) L.push('   Obs: ' + i.o);
    });
    L.push('');
    L.push('Subtotal: ' + fmtBRL(order.sub));
    if (order.fee === null) L.push('Taxa de entrega: A combinar com a lanchonete');
    else L.push('Taxa de entrega: ' + fmtBRL(order.fee));
    L.push('*Total: ' + fmtBRL(order.total) + (order.fee === null ? ' + taxa de entrega (A combinar com a lanchonete)' : '') + '*');
    L.push('');
    L.push('Pagamento: ' + (PAY_LABEL[order.pay] || order.pay));
    if (order.pay === 'dinheiro' && order.change) L.push('Troco para: ' + fmtBRL(order.change));
    if (order.pay === 'pix') L.push('Chave Pix: enviada pela loja após o pedido.');
    L.push('');
    var a = order.addr;
    var addr = a.rua + ', ' + a.num + ' — ' + a.bairro;
    if (a.comp) addr += ' (' + a.comp + ')';
    L.push('Endereço de entrega: ' + addr);
    if (a.ref) L.push('Referência: ' + a.ref);
    if (order.note) { L.push(''); L.push('Observação: ' + order.note); }
    L.push('');
    L.push(encodeCL2(order));
    return L.join('\n');
  }

  /* Retorna lista de mensagens de erro (vazia = válido). */
  function validateCheckout(d) {
    var e = [];
    if (!d.items || !d.items.some(function (i) { return i.qtd > 0; })) e.push('Adicione pelo menos um item ao pedido.');
    if (!String(d.name || '').trim()) e.push('Informe seu nome.');
    var ph = normalizePhone(d.phone);
    if (ph.length < 12 || ph.length > 13) e.push('Informe um WhatsApp válido com DDD.');
    var a = d.addr || {};
    if (!String(a.rua || '').trim()) e.push('Informe a rua da entrega.');
    if (!String(a.num || '').trim()) e.push('Informe o número da casa/prédio.');
    if (!String(a.bairro || '').trim()) e.push('Informe o bairro.');
    if (['pix', 'cartao', 'dinheiro', 'debito', 'credito', 'vale'].indexOf(d.pay) < 0) e.push('Escolha a forma de pagamento.');
    if (d.pay === 'dinheiro' && d.change) {
      var sub = (d.items || []).reduce(function (s, i) { return s + i.qtd * i.preco_centavos; }, 0);
      if (d.change < sub + (d.fee || 0)) e.push('O valor do troco precisa ser maior que o total do pedido.');
    }
    return e;
  }

  return { fmtBRL: fmtBRL, genOrderId: genOrderId, normalizePhone: normalizePhone,
           buildOrder: buildOrder, encodeCL1: encodeCL1, decodeCL1: decodeCL1, encodeCL2: encodeCL2, decodeCL2: decodeCL2,
           buildMessage: buildMessage, validateCheckout: validateCheckout, PAY_LABEL: PAY_LABEL };
});
