(function () {
  'use strict';
  var O = window.CaioOrder;
  var demo = new URLSearchParams(location.search).get('demo') === '1';
  var config = null, menu = null;
  var carrinho = {}; // id -> {item, qtd, obs}
  var pedidoId = null, pedidoFingerprint = null; // idempotência: mesmo carrinho = mesmo código

  var $ = function (s) { return document.querySelector(s); };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  function whatsLink(texto) {
    var base = 'https://wa.me/' + (config ? config.whatsapp : '5581988512696');
    return texto ? base + '?text=' + encodeURIComponent(texto) : base;
  }
  function aplicarWhats() {
    document.querySelectorAll('[data-whats]').forEach(function (a) {
      a.href = whatsLink('Olá, Caio Lanches! Quero fazer um pedido.');
      if (config && config.whatsapp_exibicao && /WhatsApp\s+[\d\s-]+/.test(a.textContent)) {
        a.textContent = 'WhatsApp ' + config.whatsapp_exibicao;
      }
    });
  }

  function itensCarrinho() {
    return Object.keys(carrinho).map(function (id) { return carrinho[id]; }).filter(function (c) { return c.qtd > 0; });
  }
  function subtotal() { return itensCarrinho().reduce(function (s, c) { return s + c.qtd * c.item.preco_centavos; }, 0); }
  function totalQtd() { return itensCarrinho().reduce(function (s, c) { return s + c.qtd; }, 0); }

  var ICONES = {
    burger: 'M12 4c4.4 0 8 2.7 8 6H4c0-3.3 3.6-6 8-6Zm-8 8h16v2.5H4V12Zm0 4.5h16c0 2.5-3.6 4.5-8 4.5s-8-2-8-4.5Z',
    complemento: 'M5 3h3l1 7H7L5 3Zm5 0h3l1 7h-2l-2-7Zm5 0h3l-1 7h-2V3ZM4 11h16l-1.6 9.2a2 2 0 0 1-2 1.8H7.6a2 2 0 0 1-2-1.8L4 11Z',
    picole: 'M12 2a5 5 0 0 1 5 5v7H7V7a5 5 0 0 1 5-5Zm-1.5 14h3v5a1.5 1.5 0 0 1-3 0v-5Z',
    bebida: 'M6 3h12l-1.2 18a2 2 0 0 1-2 1.8H9.2a2 2 0 0 1-2-1.8L6 3Zm1.4 5 .3 4h8.6l.3-4H7.4Z',
    suco: 'M7 8h10l-1 13a2 2 0 0 1-2 1.8h-4A2 2 0 0 1 8 21L7 8Zm8.5-6 1.8.7-2.6 4.3h-2L15.5 2Z'
  };
  function iconeItem(nome) {
    var d = ICONES[nome] || ICONES.burger;
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + d + '"/></svg>';
  }

  function renderMenu() {
    var cats = (menu.categorias || []).map(function (cat) {
      return { id: cat.id, nome: cat.nome, rotulo: cat.rotulo || cat.nome, itens: (cat.itens || []).filter(function (i) { return i.ativo !== false; }) };
    }).filter(function (c) { return c.itens.length; });

    if (!cats.length) { $('#menu-vazio').hidden = false; $('#categorias-nav').innerHTML = ''; $('#menu-lista').innerHTML = ''; return; }
    $('#menu-vazio').hidden = true;
    $('#categorias-nav').innerHTML = cats.map(function (c) {
      return '<a href="#cat-' + esc(c.id) + '">' + esc(c.rotulo) + '</a>';
    }).join('');
    $('#menu-lista').innerHTML = cats.map(function (cat) {
      return '<div class="categoria" id="cat-' + esc(cat.id) + '"><h3>' + esc(cat.nome) + '</h3><div class="itens">' +
        cat.itens.map(function (item) {
          var c = carrinho[item.id];
          var foto = item.foto
            ? '<img class="item-foto" src="' + esc(item.foto) + '" alt="' + esc(item.nome) + '" loading="lazy">'
            : '<div class="item-sem-foto" aria-hidden="true">' + iconeItem(item.icone) + '</div>';
          var controle = c && c.qtd > 0
            ? '<div class="qtd"><button type="button" class="menos" data-menos="' + esc(item.id) + '" aria-label="Diminuir">−</button><output>' + c.qtd + '</output><button type="button" data-mais="' + esc(item.id) + '" aria-label="Aumentar">+</button></div>'
            : '<button type="button" class="btn-adicionar" data-mais="' + esc(item.id) + '">Adicionar</button>';
          var obs = c && c.qtd > 0
            ? '<input class="item-obs" data-obs="' + esc(item.id) + '" placeholder="Observação (ex.: sem cebola)" value="' + esc(c.obs) + '">'
            : '';
          return '<article class="item">' + foto + '<div class="item-corpo"><h4>' + esc(item.nome) + '</h4><p>' + esc(item.descricao || '') + '</p>' +
            '<div class="item-rodape"><span class="item-preco">' + O.fmtBRL(item.preco_centavos) + '</span>' + controle + '</div>' + obs + '</div></article>';
        }).join('') + '</div></div>';
    }).join('');
    ligarBotoesMenu();
  }

  function acharItem(id) {
    var found = null;
    (menu.categorias || []).forEach(function (cat) { (cat.itens || []).forEach(function (i) { if (i.id === id) found = i; }); });
    return found;
  }
  function mudarQtd(id, delta) {
    if (!carrinho[id]) carrinho[id] = { item: acharItem(id), qtd: 0, obs: '' };
    carrinho[id].qtd = Math.max(0, carrinho[id].qtd + delta);
    if (carrinho[id].qtd === 0) delete carrinho[id];
    renderMenu(); renderCarrinho();
  }
  function ligarBotoesMenu() {
    document.querySelectorAll('[data-mais]').forEach(function (b) { b.onclick = function () { mudarQtd(b.dataset.mais, 1); }; });
    document.querySelectorAll('[data-menos]').forEach(function (b) { b.onclick = function () { mudarQtd(b.dataset.menos, -1); }; });
    document.querySelectorAll('[data-obs]').forEach(function (inp) {
      inp.oninput = function () { if (carrinho[inp.dataset.obs]) carrinho[inp.dataset.obs].obs = inp.value; };
    });
  }

  function renderCarrinho() {
    var itens = itensCarrinho(), sub = subtotal(), fee = config ? config.taxa_entrega_centavos : null;
    var barra = $('#barra-carrinho');
    barra.hidden = totalQtd() === 0;
    $('#barra-qtd').textContent = totalQtd() + (totalQtd() === 1 ? ' item' : ' itens');
    $('#barra-total').textContent = O.fmtBRL(sub + (fee || 0));

    $('#carrinho-vazio').hidden = itens.length > 0;
    $('#carrinho-itens').innerHTML = itens.map(function (c) {
      return '<div class="carrinho-item"><div class="ci-corpo"><strong>' + esc(c.item.nome) + '</strong>' +
        '<small>' + O.fmtBRL(c.item.preco_centavos) + ' un.' + (c.obs ? ' · Obs: ' + esc(c.obs) : '') + '</small></div>' +
        '<div class="qtd"><button type="button" class="menos" data-cmenos="' + esc(c.item.id) + '" aria-label="Diminuir">−</button><output>' + c.qtd + '</output>' +
        '<button type="button" data-cmais="' + esc(c.item.id) + '" aria-label="Aumentar">+</button></div>' +
        '<strong>' + O.fmtBRL(c.qtd * c.item.preco_centavos) + '</strong></div>';
    }).join('');
    document.querySelectorAll('[data-cmais]').forEach(function (b) { b.onclick = function () { mudarQtd(b.dataset.cmais, 1); }; });
    document.querySelectorAll('[data-cmenos]').forEach(function (b) { b.onclick = function () { mudarQtd(b.dataset.cmenos, -1); }; });

    $('#resumo-subtotal').textContent = O.fmtBRL(sub);
    $('#resumo-taxa').textContent = fee === null || fee === undefined ? 'A combinar com a lanchonete' : O.fmtBRL(fee);
    $('#resumo-taxa-aviso').hidden = !(fee === null || fee === undefined);
    $('#resumo-total').textContent = O.fmtBRL(sub + (fee || 0)) + (fee === null || fee === undefined ? ' + taxa a combinar' : '');
  }

  function renderPagamentos() {
    var labels = { pix: 'Pix', cartao: 'Cartão na entrega', dinheiro: 'Dinheiro', debito: 'Débito na maquininha', credito: 'Crédito na maquininha', vale: 'Vale refeição/alimentação' };
    var pays = (config && config.pagamentos) || ['dinheiro', 'pix', 'debito', 'credito', 'vale'];
    $('#pagamentos').innerHTML = pays.map(function (p, i) {
      return '<label><input type="radio" name="pagamento" value="' + esc(p) + '"' + (i === 0 ? ' checked' : '') + '> ' + esc(labels[p] || p) + '</label>';
    }).join('');
    document.querySelectorAll('input[name=pagamento]').forEach(function (r) { r.onchange = atualizarPagamento; });
    atualizarPagamento();
  }
  function pagamentoAtual() {
    var r = document.querySelector('input[name=pagamento]:checked');
    return r ? r.value : null;
  }
  function atualizarPagamento() {
    var p = pagamentoAtual();
    $('#troco-wrap').hidden = p !== 'dinheiro';
    var chavePix = (config && config.pix_chave) || '81 98851-2696';
    $('#pix-aviso').textContent = 'Chave Pix: ' + chavePix + '. Envie o comprovante antes de a loja começar a preparar o pedido.';
    $('#pix-aviso').hidden = p !== 'pix';
  }

  function abrirDrawer() { $('#drawer').hidden = false; $('#drawer-fundo').hidden = false; document.body.style.overflow = 'hidden'; }
  function fecharDrawer() { $('#drawer').hidden = true; $('#drawer-fundo').hidden = true; document.body.style.overflow = ''; }
  $('#barra-carrinho').onclick = abrirDrawer;
  $('#drawer-fechar').onclick = fecharDrawer;
  $('#drawer-fundo').onclick = fecharDrawer;

  function parseReais(txt) {
    var v = String(txt || '').replace(/[^\d,.-]/g, '').replace(/\./g, '').replace(',', '.');
    var n = parseFloat(v);
    return isNaN(n) || n <= 0 ? null : Math.round(n * 100);
  }

  $('#checkout').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var dados = {
      items: itensCarrinho().map(function (c) { return { nome: c.item.nome, qtd: c.qtd, preco_centavos: c.item.preco_centavos, obs: c.obs }; }),
      fee: config.taxa_entrega_centavos,
      pay: pagamentoAtual(),
      pixChave: config.pix_chave,
      change: pagamentoAtual() === 'dinheiro' ? parseReais($('#f-troco').value) : null,
      name: $('#f-nome').value, phone: $('#f-telefone').value,
      addr: { rua: $('#f-rua').value, num: $('#f-num').value, bairro: $('#f-bairro').value, comp: $('#f-comp').value, ref: $('#f-ref').value },
      note: $('#f-obs').value
    };
    var erros = O.validateCheckout(dados);
    var caixa = $('#erros');
    if (erros.length) {
      caixa.hidden = false;
      caixa.innerHTML = '<ul>' + erros.map(function (e) { return '<li>' + esc(e) + '</li>'; }).join('') + '</ul>';
      caixa.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    caixa.hidden = true;
    // Idempotência: reenviar o mesmo pedido (sem mudar nada) reusa o mesmo código.
    var fingerprint = JSON.stringify(dados);
    if (fingerprint !== pedidoFingerprint) { pedidoId = O.genOrderId(); pedidoFingerprint = fingerprint; }
    dados.id = pedidoId;
    var order = O.buildOrder(dados);
    window.open(whatsLink(O.buildMessage(order)), '_blank');
  });

  // Logo animada: se o vídeo não carregar, mostra a logo estática no mesmo espaço.
  var video = $('#logo-video');
  video.addEventListener('error', function () { video.hidden = true; $('#logo-estatica').hidden = false; }, true);

  // Scroll-reveal vertical (padrão Vanusa)
  var io = ('IntersectionObserver' in window) ? new IntersectionObserver(function (entries) {
    entries.forEach(function (e) { e.target.classList.toggle('visivel', e.isIntersecting); });
  }, { threshold: 0, rootMargin: '0px 0px -40px 0px' }) : null; // threshold 0: secao do cardapio e alta demais p/ 0.12 (12% > tela)
  document.querySelectorAll('.reveal').forEach(function (el) { if (io) io.observe(el); else el.classList.add('visivel'); });

  if (demo) $('#demo-faixa').hidden = false;

  Promise.all([
    fetch('config.json').then(function (r) { return r.json(); }),
    fetch(demo ? 'menu.demo.json' : 'menu.json').then(function (r) { return r.json(); })
  ]).then(function (res) {
    config = res[0]; menu = res[1];
    aplicarWhats(); renderMenu(); renderPagamentos(); renderCarrinho();
    document.body.dataset.pronto = '1';
    if (location.hash && location.hash.indexOf('selftest') < 0) { var alvo = document.querySelector(location.hash); if (alvo) alvo.scrollIntoView(); }
    // Gancho de autoteste p/ screenshots headless: #selftest / #selftest-carrinho
    if (location.hash.indexOf('selftest') >= 0) {
      if (location.hash.indexOf('cardapio') >= 0) { document.querySelector('#cardapio').scrollIntoView(); }
      if (location.hash.indexOf('rodape') >= 0) { document.querySelector('.rodape').scrollIntoView(); }
      if (location.hash.indexOf('carrinho') >= 0) {
        var primeiro = document.querySelector('[data-mais]');
        if (primeiro) { primeiro.click(); primeiro = document.querySelector('[data-mais]'); if (primeiro) primeiro.click(); }
        abrirDrawer();
      }
      setTimeout(function () {
        document.body.dataset.scrollw = document.documentElement.scrollWidth;
        document.body.dataset.clientw = document.documentElement.clientWidth;
        document.title = 'SELFTEST scrollW=' + document.documentElement.scrollWidth + ' clientW=' + document.documentElement.clientWidth;
        var d = document.createElement('div');
        d.textContent = document.title;
        d.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:999;background:#000;color:#0f0;font:700 13px monospace;padding:6px 8px;border-radius:8px';
        document.body.appendChild(d);
      }, 400);
    }
  }).catch(function (err) {
    $('#menu-vazio').hidden = false;
    aplicarWhats();
    console.error('Erro ao carregar cardápio/config:', err);
  });
})();
