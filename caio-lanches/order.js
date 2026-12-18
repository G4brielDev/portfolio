/* Caio Lanches — mensagem de pedido do site cardápio.
   Mensagem 100% humana e legível para o WhatsApp da loja: nenhum código
   técnico/estruturado no texto. O aplicativo lê as linhas legíveis e o
   código curto do pedido (CL-XXXXXX) garante a idempotência.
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
      pixChave: String(input.pixChave || '81 98851-2696').trim(),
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
    if (order.pay === 'pix') {
      L.push('Chave Pix: ' + (order.pixChave || '81 98851-2696'));
      L.push('Envie o comprovante do Pix antes de a loja começar a preparar o pedido.');
    }
    L.push('');
    var a = order.addr;
    var addr = a.rua + ', ' + a.num + ' — ' + a.bairro;
    if (a.comp) addr += ' (' + a.comp + ')';
    L.push('Endereço de entrega: ' + addr);
    if (a.ref) L.push('Referência: ' + a.ref);
    if (order.note) { L.push(''); L.push('Observação: ' + order.note); }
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
           buildOrder: buildOrder, buildMessage: buildMessage,
           validateCheckout: validateCheckout, PAY_LABEL: PAY_LABEL };
});
