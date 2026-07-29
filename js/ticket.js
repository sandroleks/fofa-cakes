/*
 * The order ticket. A narrow slip of off-white paper with a torn bottom edge,
 * drawn to canvas so it saves as an image and drops straight into a DM.
 * This is the one loud thing in the app.
 */
window.Ticket = (function () {

  var W = 520;
  var PAD = 38;

  var PAPER = '#FBF6F1';
  var INK = '#2A211E';
  var INK_70 = 'rgba(42,33,30,.70)';
  var INK_44 = 'rgba(42,33,30,.44)';
  var HAIR = 'rgba(42,33,30,.16)';
  var CARAMEL = '#8A4B2A';
  var GLAZE = '#F0A6B6';
  var BERRY = '#4A1F3D';

  var DISPLAY = '"Fraunces",Georgia,serif';
  var MONO = '"IBM Plex Mono",Menlo,monospace';

  /* Deterministic noise, so the same cake tears the same way every time. */
  function seedFrom(str) {
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }
  function rng(seed) {
    var s = seed || 1;
    return function () {
      s ^= s << 13; s >>>= 0;
      s ^= s >> 17;
      s ^= s << 5; s >>>= 0;
      return s / 4294967296;
    };
  }

  /* ── text helpers ─────────────────────────────────────── */

  function tracked(ctx, text, x, y, spacing, align) {
    var chars = String(text).split('');
    var total = 0, i;
    for (i = 0; i < chars.length; i++) total += ctx.measureText(chars[i]).width + spacing;
    total -= spacing;
    var cx = align === 'right' ? x - total : align === 'center' ? x - total / 2 : x;
    for (i = 0; i < chars.length; i++) {
      ctx.fillText(chars[i], cx, y);
      cx += ctx.measureText(chars[i]).width + spacing;
    }
    return total;
  }

  function wrap(ctx, text, maxWidth) {
    var words = String(text || '').split(/\s+/).filter(Boolean);
    if (!words.length) return [''];
    var lines = [], line = words[0];
    for (var i = 1; i < words.length; i++) {
      var test = line + ' ' + words[i];
      if (ctx.measureText(test).width <= maxWidth) line = test;
      else { lines.push(line); line = words[i]; }
    }
    lines.push(line);
    return lines.slice(0, 3);
  }

  /* ── layout + paint in one pass ───────────────────────── */

  function compose(ctx, model, paint) {
    var innerW = W - PAD * 2;
    var left = PAD;
    var right = W - PAD;
    var y = 0;

    function rule(dashed, colour) {
      if (paint) {
        ctx.save();
        ctx.strokeStyle = colour || HAIR;
        ctx.lineWidth = 1;
        if (dashed) ctx.setLineDash([3, 4]);
        ctx.beginPath();
        ctx.moveTo(left, y + 0.5);
        ctx.lineTo(right, y + 0.5);
        ctx.stroke();
        ctx.restore();
      }
      y += 1;
    }

    function row(label, value, opts) {
      opts = opts || {};
      var h = opts.sub ? 34 : 26;
      if (paint) {
        ctx.textBaseline = 'alphabetic';
        ctx.textAlign = 'left';
        ctx.fillStyle = opts.strong ? INK : INK_70;
        ctx.font = (opts.strong ? '600 ' : '400 ') + (opts.size || 14) + 'px ' + MONO;
        ctx.fillText(label, left, y + 15);
        if (opts.sub) {
          ctx.fillStyle = INK_44;
          ctx.font = '400 11.5px ' + MONO;
          ctx.fillText(opts.sub, left, y + 29);
        }
        ctx.textAlign = 'right';
        ctx.fillStyle = opts.valueColour || INK;
        ctx.font = '600 ' + (opts.valueSize || opts.size || 14.5) + 'px ' + MONO;
        ctx.fillText(value, right, y + 15);
        ctx.textAlign = 'left';
      }
      y += h;
    }

    /* eyebrow: what the cake physically is, and when it was priced */
    y = 46;
    if (paint) {
      ctx.font = '500 11px ' + MONO;
      ctx.fillStyle = INK_44;
      ctx.textAlign = 'left';
      tracked(ctx, model.eyebrow.toUpperCase(), left, y, 1.4, 'left');
      ctx.textAlign = 'right';
      tracked(ctx, model.date.toUpperCase(), right, y, 1.4, 'right');
      ctx.textAlign = 'left';
    }
    y += 22;

    /* cake name */
    ctx.font = '600 37px ' + DISPLAY;
    var nameLines = wrap(ctx, model.name, innerW);
    if (paint) {
      ctx.fillStyle = INK;
      ctx.textAlign = 'left';
      nameLines.forEach(function (l, i) {
        ctx.fillText(l, left, y + 30 + i * 40);
      });
    }
    y += nameLines.length * 40 + 4;

    y += 14;
    rule(false);
    y += 12;

    /* breakdown */
    model.rows.forEach(function (r) { row(r.label, r.value, r.opts); });

    y += 4;
    rule(false, 'rgba(42,33,30,.55)');
    y += 8;
    row('Total cost', model.totalCost, { strong: true, size: 15, valueSize: 16 });

    /* the price */
    y += 20;
    if (paint) {
      ctx.font = '500 11px ' + MONO;
      ctx.fillStyle = INK_44;
      tracked(ctx, model.priceLabel.toUpperCase(), left, y + 11, 1.6, 'left');
    }
    y += 20;
    if (paint) {
      ctx.font = '600 46px ' + DISPLAY;
      ctx.fillStyle = model.priceColour || CARAMEL;
      ctx.textAlign = 'left';
      ctx.fillText(model.price, left, y + 38);
    }
    y += 52;

    if (model.priceNote) {
      if (paint) {
        ctx.font = '400 12.5px ' + MONO;
        ctx.fillStyle = model.priceNoteColour || CARAMEL;
        var noteLines = wrap(ctx, model.priceNote, innerW);
        noteLines.forEach(function (l, i) { ctx.fillText(l, left, y + 11 + i * 16); });
        y += noteLines.length * 16;
      } else {
        ctx.font = '400 12.5px ' + MONO;
        y += wrap(ctx, model.priceNote, innerW).length * 16;
      }
      y += 6;
    }

    y += 10;
    rule(true);
    y += 10;

    model.footRows.forEach(function (r) { row(r.label, r.value, r.opts); });

    /* ingredient share, one flat bar — where the money goes */
    if (model.share && model.share.length) {
      y += 10;
      if (paint) {
        var barY = y, barH = 9, x = left;
        ctx.save();
        model.share.forEach(function (s, i) {
          var w = Math.max(2, (s.pct / 100) * innerW);
          if (i === model.share.length - 1) w = Math.max(2, right - x);
          ctx.fillStyle = s.colour;
          ctx.fillRect(x, barY, w, barH);
          x += w;
        });
        ctx.restore();
        /* only as many names as actually fit on the slip */
        ctx.font = '400 11px ' + MONO;
        ctx.fillStyle = INK_44;
        var parts = model.share.map(function (s) { return s.name + ' ' + Math.round(s.pct) + '%'; });
        var label = '';
        for (var p = 0; p < parts.length; p++) {
          var next = label ? label + ' · ' + parts[p] : parts[p];
          if (ctx.measureText(next).width > innerW) break;
          label = next;
        }
        ctx.fillText(label || parts[0], left, barY + barH + 15);
      }
      y += 9 + 20;
    }

    /* foot */
    y += 30;
    if (paint) {
      ctx.textAlign = 'center';
      ctx.font = '600 27px ' + DISPLAY;
      ctx.fillStyle = CARAMEL;
      ctx.fillText('Fofa', W / 2, y + 20);
      ctx.font = '400 11px ' + MONO;
      ctx.fillStyle = INK_44;
      tracked(ctx, '@FOFA.PORTO · PORTO', W / 2, y + 40, 1.6, 'center');
      ctx.textAlign = 'left';
    }
    y += 52;

    y += 34; /* room for the tear */
    return y;
  }

  /* ── paper shape ──────────────────────────────────────── */

  function paperPath(ctx, h, rand) {
    var tearTop = h - 26;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(W, 0);
    ctx.lineTo(W, tearTop);
    var x = W;
    while (x > 0) {
      var step = 6 + rand() * 13;
      x -= step;
      if (x < 0) x = 0;
      ctx.lineTo(x, tearTop + rand() * 20);
    }
    ctx.lineTo(0, tearTop);
    ctx.closePath();
  }

  function speckle(ctx, h, rand) {
    ctx.save();
    for (var i = 0; i < 140; i++) {
      var x = rand() * W;
      var y = rand() * (h - 30);
      var r = rand() * 0.9 + 0.2;
      ctx.fillStyle = 'rgba(138,75,42,' + (0.035 + rand() * 0.045).toFixed(3) + ')';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  /* ── model ────────────────────────────────────────────── */

  function buildModel(recipe, costed) {
    var rows = [
      { label: 'Ingredients', value: F.eur(costed.ingredientCost) },
      { label: 'Box & packaging', value: F.eur(costed.box) },
      { label: 'Electricity & gas', value: F.eur(costed.energy) }
    ];
    if (costed.delivery > 0) rows.push({ label: 'Delivery', value: F.eur(costed.delivery) });
    rows.push({
      label: 'Labour',
      value: F.eur(costed.labourCost),
      opts: { sub: F.num(costed.hours, 2) + ' h × ' + F.eur(costed.rate) }
    });

    var usingMy = !!costed.my;
    var price = usingMy ? costed.my.price : costed.price;
    var profit = usingMy ? costed.my.profit : costed.profit;
    var margin = usingMy ? costed.my.margin : costed.margin;
    var perSlice = usingMy ? costed.my.perSlice : costed.pricePerSlice;

    var priceNote = null, priceColour = CARAMEL, priceNoteColour = CARAMEL;
    if (usingMy) {
      if (costed.my.belowCost) {
        priceNote = 'This is under what the cake costs you. Fofa suggests ' + F.eur(costed.price) + '.';
        priceColour = BERRY; priceNoteColour = BERRY;
      } else if (costed.my.belowFloor) {
        priceNote = 'Below your ' + F.eur(costed.floor) + ' minimum. Fofa suggests ' + F.eur(costed.price) + '.';
        priceNoteColour = BERRY;
      }
    } else if (costed.floorApplied) {
      priceNote = 'This is your ' + F.eur(costed.floor) + ' minimum, not the maths. The markup worked out at ' + F.eur(costed.roundedPrice) + '.';
    }

    return {
      name: recipe.name || 'Untitled cake',
      eyebrow: F.num(recipe.tinCm, 1) + ' cm · ' + costed.slices + ' slices',
      date: F.shortDate(F.todayISO()),
      rows: rows,
      totalCost: F.eur(costed.totalCost),
      priceLabel: usingMy ? 'Your price' : 'Suggested price',
      price: F.eur(price),
      priceColour: priceColour,
      priceNote: priceNote,
      priceNoteColour: priceNoteColour,
      footRows: [
        { label: 'Cost per slice', value: F.eur(costed.costPerSlice) },
        { label: 'Price per slice', value: F.eur(perSlice) },
        { label: 'Profit', value: F.eur(profit), opts: { valueColour: profit < 0 ? BERRY : INK } },
        { label: 'Real margin', value: F.pct(margin), opts: { valueColour: margin < 0 ? BERRY : INK } }
      ],
      share: costed.share
    };
  }

  /* ── render ───────────────────────────────────────────── */

  function fontsReady() {
    if (!document.fonts || !document.fonts.load) return Promise.resolve();
    return Promise.all([
      document.fonts.load('600 37px "Fraunces"'),
      document.fonts.load('600 46px "Fraunces"'),
      document.fonts.load('400 14px "IBM Plex Mono"'),
      document.fonts.load('600 15px "IBM Plex Mono"')
    ]).catch(function () { /* fall back to the stack in DISPLAY/MONO */ });
  }

  function render(recipe, costed) {
    var model = buildModel(recipe, costed);
    var dpr = Math.min(3, Math.max(2, window.devicePixelRatio || 1));

    return fontsReady().then(function () {
      var probe = document.createElement('canvas').getContext('2d');
      var h = Math.ceil(compose(probe, model, false));

      var canvas = document.createElement('canvas');
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(h * dpr);
      var ctx = canvas.getContext('2d');
      ctx.scale(dpr, dpr);

      var rand = rng(seedFrom(model.name + '|' + h));

      ctx.save();
      paperPath(ctx, h, rand);
      ctx.fillStyle = PAPER;
      ctx.fill();
      ctx.clip();
      speckle(ctx, h, rand);

      /* a thin glaze-pink stripe down the left edge — the only decoration */
      ctx.fillStyle = GLAZE;
      ctx.fillRect(0, 0, 5, h);

      ctx.textBaseline = 'alphabetic';
      compose(ctx, model, true);
      ctx.restore();

      return { canvas: canvas, dataURL: canvas.toDataURL('image/png'), width: W, height: h };
    });
  }

  function fileName(recipe) {
    var slug = String(recipe.name || 'cake').toLowerCase()
      .normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'cake';
    return 'fofa-' + slug + '.png';
  }

  return { render: render, fileName: fileName };
})();
