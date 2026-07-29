/*
 * Instagram story menu cards. 1080×1920, auto-split when the list overflows.
 * Sibling to ticket.js — same paper, fonts, and export path.
 */
window.Menu = (function () {

  var W = 1080;
  var H = 1920;
  var PAD = 72;
  var INNER = W - PAD * 2;

  var TOP = 120;
  var FOOT_TOP = 1680;
  var ITEM_START = 320;
  var ITEM_MAX_END = FOOT_TOP - 24;

  var PAPER = '#FBF6F1';
  var INK = '#2A211E';
  var INK_70 = 'rgba(42,33,30,.70)';
  var INK_44 = 'rgba(42,33,30,.44)';
  var HAIR = 'rgba(42,33,30,.16)';
  var CARAMEL = '#8A4B2A';
  var GLAZE = '#F0A6B6';

  var DISPLAY = '"Fraunces",Georgia,serif';
  var MONO = '"IBM Plex Mono",Menlo,monospace';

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

  function wrap(ctx, text, maxWidth, maxLines) {
    var words = String(text || '').split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    maxLines = maxLines || 2;
    var lines = [], line = words[0];
    for (var i = 1; i < words.length; i++) {
      var test = line + ' ' + words[i];
      if (ctx.measureText(test).width <= maxWidth) line = test;
      else { lines.push(line); line = words[i]; if (lines.length >= maxLines) break; }
    }
    if (lines.length < maxLines) lines.push(line);
    else if (line && lines.length) {
      var last = lines[lines.length - 1];
      while (ctx.measureText(last + '…').width > maxWidth && last.length > 1) {
        last = last.slice(0, -1);
      }
      lines[lines.length - 1] = last + '…';
    }
    return lines;
  }

  function truncate(ctx, text, maxWidth) {
    var s = String(text || '');
    if (ctx.measureText(s).width <= maxWidth) return s;
    while (s.length > 1 && ctx.measureText(s + '…').width > maxWidth) s = s.slice(0, -1);
    return s + '…';
  }

  function speckle(ctx, rand) {
    ctx.save();
    for (var i = 0; i < 220; i++) {
      var x = rand() * W;
      var y = rand() * H;
      var r = rand() * 1.1 + 0.2;
      ctx.fillStyle = 'rgba(138,75,42,' + (0.03 + rand() * 0.04).toFixed(3) + ')';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  /* ── item height probe ────────────────────────────────── */

  function measureItems(ctx, items, startY) {
    var y = startY;
    var left = PAD;
    var i, item, meta, descLines, gap = 40;

    for (i = 0; i < items.length; i++) {
      item = items[i];
      y += 44;
      ctx.font = '600 42px ' + DISPLAY;

      meta = item.metaLine;
      if (meta) {
        y += 8;
        ctx.font = '600 24px ' + MONO;
        y += 32;
      }

      if (item.description) {
        ctx.font = '400 20px ' + MONO;
        descLines = wrap(ctx, item.description, INNER, 2);
        y += 22 + (descLines.length - 1) * 28 + 8;
      }

      y += gap;
      if (i < items.length - 1) y += 12;
    }
    return y;
  }

  function buildItemModels(items) {
    return items.map(function (item) {
      var parts = [];
      if (item.weightLabel) parts.push(item.weightLabel);
      if (item.price) parts.push(item.price);
      return {
        name: item.name || 'Untitled cake',
        metaLine: parts.join('  ·  '),
        description: item.description || ''
      };
    });
  }

  function packSlides(models) {
    var slides = [];
    var i = 0;
    var probe = document.createElement('canvas').getContext('2d');

    while (i < models.length) {
      var chunk = [];
      while (i < models.length) {
        chunk.push(models[i]);
        var endY = measureItems(probe, chunk, ITEM_START);
        if (endY > ITEM_MAX_END) {
          chunk.pop();
          if (!chunk.length) {
            chunk.push(models[i]);
            i += 1;
          }
          break;
        }
        i += 1;
      }
      if (chunk.length) slides.push(chunk);
    }
    return slides.length ? slides : [[]];
  }

  /* ── paint one slide ──────────────────────────────────── */

  function paintSlide(ctx, slideModel, rand) {
    var left = PAD;
    var right = W - PAD;
    var mid = W / 2;
    var y = TOP;

    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, W, H);

    speckle(ctx, rand);

    ctx.fillStyle = GLAZE;
    ctx.fillRect(0, 0, W, 6);

    ctx.textBaseline = 'alphabetic';

    ctx.fillStyle = CARAMEL;
    ctx.font = '600 18px ' + MONO;
    ctx.textAlign = 'center';
    tracked(ctx, 'FOFA', mid, y + 20, 6, 'center');

    /* Clear of the eyebrow: the 64px display ascenders reach ~46px above
       their baseline, so 52 put the title's caps inside the FOFA band. */
    y += 80;
    ctx.fillStyle = INK;
    ctx.font = '600 64px ' + DISPLAY;
    ctx.textAlign = 'center';
    var title = truncate(ctx, slideModel.title || 'Menu', INNER);
    ctx.fillText(title, mid, y);

    y += 28;
    ctx.fillStyle = INK_44;
    ctx.font = '400 18px ' + MONO;
    ctx.textAlign = 'center';
    ctx.fillText(F.shortDate(F.todayISO()), mid, y);

    y = ITEM_START - 36;
    ctx.strokeStyle = HAIR;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(left, y);
    ctx.lineTo(right, y);
    ctx.stroke();

    y = ITEM_START;
    var items = slideModel.items;
    var i, item, meta, descLines, gap = 40;

    for (i = 0; i < items.length; i++) {
      item = items[i];
      y += 44;

      ctx.textAlign = 'left';
      ctx.fillStyle = INK;
      ctx.font = '600 42px ' + DISPLAY;
      ctx.fillText(truncate(ctx, item.name, INNER), left, y);

      meta = item.metaLine;
      if (meta) {
        y += 8;
        ctx.fillStyle = CARAMEL;
        ctx.font = '600 24px ' + MONO;
        ctx.fillText(meta, left, y + 24);
        y += 32;
      }

      if (item.description) {
        ctx.fillStyle = INK_70;
        ctx.font = '400 20px ' + MONO;
        descLines = wrap(ctx, item.description, INNER, 2);
        for (var d = 0; d < descLines.length; d++) {
          ctx.fillText(descLines[d], left, y + 22 + d * 28);
        }
        y += 22 + (descLines.length - 1) * 28 + 8;
      }

      y += gap;
      if (i < items.length - 1) {
        y += 6;
        ctx.strokeStyle = HAIR;
        ctx.beginPath();
        ctx.moveTo(left, y);
        ctx.lineTo(right, y);
        ctx.stroke();
        y += 6;
      }
    }

    var footY = FOOT_TOP;
    ctx.strokeStyle = HAIR;
    ctx.beginPath();
    ctx.moveTo(left, footY);
    ctx.lineTo(right, footY);
    ctx.stroke();

    ctx.fillStyle = INK_44;
    ctx.font = '500 20px ' + MONO;
    ctx.textAlign = 'center';
    ctx.fillText('@fofa.porto', mid, footY + 48);

    if (slideModel.slideCount > 1) {
      ctx.fillStyle = INK_44;
      ctx.font = '400 16px ' + MONO;
      ctx.fillText(
        slideModel.slideIndex + ' / ' + slideModel.slideCount,
        mid,
        footY + 88
      );
    }
  }

  /* ── render ───────────────────────────────────────────── */

  function fontsReady() {
    if (!document.fonts || !document.fonts.load) return Promise.resolve();
    return Promise.all([
      document.fonts.load('600 64px "Fraunces"'),
      document.fonts.load('600 42px "Fraunces"'),
      document.fonts.load('400 20px "IBM Plex Mono"'),
      document.fonts.load('600 24px "IBM Plex Mono"')
    ]).catch(function () { /* stack fallback */ });
  }

  function render(opts) {
    opts = opts || {};
    var title = opts.title || 'Menu';
    var rawItems = opts.items || [];
    var models = buildItemModels(rawItems);
    var chunks = packSlides(models);
    var slideCount = chunks.length;
    var dpr = Math.min(3, Math.max(2, window.devicePixelRatio || 1));
    var seed = seedFrom(title + '|' + rawItems.map(function (it) { return it.id || it.name; }).join(','));

    return fontsReady().then(function () {
      var slides = [];
      var idx;

      for (idx = 0; idx < chunks.length; idx++) {
        var slideModel = {
          title: title,
          items: chunks[idx],
          slideIndex: idx + 1,
          slideCount: slideCount
        };
        var rand = rng(seed + idx);

        var canvas = document.createElement('canvas');
        canvas.width = Math.round(W * dpr);
        canvas.height = Math.round(H * dpr);
        var ctx = canvas.getContext('2d');
        ctx.scale(dpr, dpr);

        paintSlide(ctx, slideModel, rand);

        slides.push({
          canvas: canvas,
          dataURL: canvas.toDataURL('image/png'),
          width: W,
          height: H,
          index: idx + 1
        });
      }

      return { slides: slides, slideCount: slideCount };
    });
  }

  function fileName(index, total) {
    var date = F.todayISO();
    if (total > 1) return 'fofa-menu-' + date + '-' + index + '.png';
    return 'fofa-menu-' + date + '.png';
  }

  return { render: render, fileName: fileName };
})();
