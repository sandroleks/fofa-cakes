/*
 * Instagram story cake menus. The visual is intentionally fixed to the Fofa
 * template; content is split into predictable groups of three cakes.
 */
window.Menu = (function () {

  var W = 1080;
  var H = 1920;
  var ITEMS_PER_SLIDE = 3;

  var HEADER_BASE = 625;
  var CONTENT_LEFT = 198;
  var CONTENT_RIGHT = 882;
  var CONTENT_WIDTH = CONTENT_RIGHT - CONTENT_LEFT;
  var BODY_TOP = 735;
  var ITEM_HEIGHT = 265;

  var PAPER = '#FBF5EF';
  var INK = '#171716';
  var INK_SOFT = '#344044';
  var CARAMEL = '#6D321E';
  var BERRY = '#B52049';
  var GLAZE = '#F3ADB9';
  var DOT = '#E995A5';

  var DISPLAY = '"DM Serif Display",Georgia,serif';
  var SCRIPT = '"Allura","Brush Script MT",cursive';
  var MONO = '"IBM Plex Mono",Menlo,monospace';

  var assetPromise;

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

  function loadImage(src) {
    return new Promise(function (resolve) {
      var image = new Image();
      image.onload = function () { resolve(image); };
      image.onerror = function () { resolve(null); };
      image.src = src;
    });
  }

  function assetsReady() {
    if (!assetPromise) {
      assetPromise = Promise.all([
        loadImage('assets/fofa-seal.png'),
        loadImage('assets/fofa-heart.png')
      ]).then(function (images) {
        return { logo: images[0], heart: images[1] };
      });
    }
    return assetPromise;
  }

  function wrap(ctx, text, maxWidth, maxLines) {
    var words = String(text || '').split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    var lines = [];
    var line = words.shift();

    while (words.length) {
      var next = words.shift();
      var test = line + ' ' + next;
      if (ctx.measureText(test).width <= maxWidth) {
        line = test;
      } else {
        lines.push(line);
        line = next;
        if (lines.length === maxLines - 1) {
          line += words.length ? ' ' + words.join(' ') : '';
          break;
        }
      }
    }
    lines.push(line);

    if (lines.length > maxLines) lines = lines.slice(0, maxLines);
    var lastIndex = lines.length - 1;
    var last = lines[lastIndex];
    while (ctx.measureText(last + '…').width > maxWidth && last.length > 1) {
      last = last.slice(0, -1);
    }
    if (last !== lines[lastIndex]) lines[lastIndex] = last.trimEnd() + '…';
    return lines;
  }

  function truncate(ctx, text, maxWidth) {
    var value = String(text || '');
    if (ctx.measureText(value).width <= maxWidth) return value;
    while (value.length > 1 && ctx.measureText(value + '…').width > maxWidth) {
      value = value.slice(0, -1);
    }
    return value.trimEnd() + '…';
  }

  function trackedText(ctx, text, x, y, spacing) {
    var chars = String(text).split('');
    var width = 0;
    for (var i = 0; i < chars.length; i++) {
      width += ctx.measureText(chars[i]).width;
      if (i < chars.length - 1) width += spacing;
    }
    var cursor = x - width / 2;
    for (var j = 0; j < chars.length; j++) {
      ctx.fillText(chars[j], cursor, y);
      cursor += ctx.measureText(chars[j]).width + spacing;
    }
  }

  function truncateTracked(ctx, text, maxWidth, spacing) {
    var value = String(text || '');
    function widthOf(input) {
      var width = 0;
      for (var i = 0; i < input.length; i++) {
        width += ctx.measureText(input[i]).width;
        if (i < input.length - 1) width += spacing;
      }
      return width;
    }
    if (widthOf(value) <= maxWidth) return value;
    while (value.length > 1 && widthOf(value + '…') > maxWidth) {
      value = value.slice(0, -1);
    }
    return value.trimEnd() + '…';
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
    for (var i = 0; i < models.length; i += ITEMS_PER_SLIDE) {
      slides.push(models.slice(i, i + ITEMS_PER_SLIDE));
    }
    return slides.length ? slides : [[]];
  }

  function posterTitle(value) {
    var title = String(value || 'Menu').trim();
    if (!title || /^menu$/i.test(title)) return 'CAKE MENU';
    return title.toUpperCase();
  }

  function paperTexture(ctx, rand) {
    ctx.save();
    for (var i = 0; i < 620; i++) {
      var x = rand() * W;
      var y = rand() * H;
      var radius = rand() * 1.15 + 0.18;
      ctx.fillStyle = 'rgba(111,70,48,' + (0.018 + rand() * 0.024).toFixed(3) + ')';
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function headerPath(ctx) {
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(W, 0);
    ctx.lineTo(W, HEADER_BASE);
    for (var x = W; x >= 0; x -= 4) {
      var y = HEADER_BASE + Math.sin((x / 158) * Math.PI * 2) * 17;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(0, 0);
    ctx.closePath();
  }

  function drawHeader(ctx, title, assets, rand) {
    headerPath(ctx);
    ctx.fillStyle = GLAZE;
    ctx.fill();

    ctx.save();
    headerPath(ctx);
    ctx.clip();
    for (var i = 0; i < 360; i++) {
      var x = rand() * W;
      var y = rand() * (HEADER_BASE + 25);
      ctx.fillStyle = 'rgba(129,47,65,' + (0.014 + rand() * 0.024).toFixed(3) + ')';
      ctx.fillRect(x, y, rand() * 1.5 + 0.2, rand() * 1.5 + 0.2);
    }
    ctx.restore();

    if (assets.logo) {
      ctx.drawImage(
        assets.logo,
        190, 100, 875, 1010,
        451, 175, 178, 205
      );
    }

    ctx.fillStyle = BERRY;
    ctx.font = '400 92px ' + DISPLAY;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    trackedText(
      ctx,
      truncateTracked(ctx, posterTitle(title), 760, 7),
      W / 2,
      468,
      7
    );

    ctx.fillStyle = CARAMEL;
    ctx.font = '400 58px ' + SCRIPT;
    ctx.fillText('Porto', W / 2, 550);

    ctx.fillStyle = CARAMEL;
    ctx.beginPath();
    ctx.arc(438, 526, 5, 0, Math.PI * 2);
    ctx.arc(642, 526, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  function dottedRule(ctx, y) {
    ctx.save();
    ctx.fillStyle = DOT;
    for (var x = CONTENT_LEFT; x <= CONTENT_RIGHT; x += 9) {
      ctx.beginPath();
      ctx.arc(x, y, 2.1, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawItems(ctx, items) {
    for (var i = 0; i < items.length; i++) {
      var item = items[i];
      var top = BODY_TOP + i * ITEM_HEIGHT;

      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = INK;
      ctx.font = '400 47px ' + DISPLAY;
      ctx.fillText(truncate(ctx, item.name, CONTENT_WIDTH), CONTENT_LEFT, top + 60);

      if (item.metaLine) {
        ctx.fillStyle = CARAMEL;
        ctx.font = '600 24px ' + MONO;
        ctx.fillText(truncate(ctx, item.metaLine, CONTENT_WIDTH), CONTENT_LEFT, top + 113);
      }

      if (item.description) {
        ctx.fillStyle = INK_SOFT;
        ctx.font = '400 19px ' + MONO;
        var lines = wrap(ctx, item.description, CONTENT_WIDTH, 2);
        for (var d = 0; d < lines.length; d++) {
          ctx.fillText(lines[d], CONTENT_LEFT, top + 159 + d * 28);
        }
      }

      if (i < items.length - 1) dottedRule(ctx, top + 210);
    }
  }

  function scallopedPill(ctx, x, y, width, height) {
    var radius = height / 2;
    var step = 24;

    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    for (var px = x + radius; px < x + width - radius; px += step) {
      var end = Math.min(px + step, x + width - radius);
      ctx.quadraticCurveTo((px + end) / 2, y - 5, end, y);
    }
    ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
    ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
    for (var bx = x + width - radius; bx > x + radius; bx -= step) {
      var bend = Math.max(bx - step, x + radius);
      ctx.quadraticCurveTo((bx + bend) / 2, y + height + 5, bend, y + height);
    }
    ctx.quadraticCurveTo(x, y + height, x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
  }

  function drawFooter(ctx, slideModel, assets) {
    var badgeX = 340;
    var badgeY = 1510;
    var badgeW = 400;
    var badgeH = 78;
    var mid = W / 2;

    ctx.save();
    scallopedPill(ctx, badgeX, badgeY, badgeW, badgeH);
    ctx.fillStyle = 'rgba(243,173,185,.45)';
    ctx.fill();
    ctx.strokeStyle = '#DC7F91';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    ctx.strokeStyle = '#E995A5';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    [
      [badgeX - 38, badgeY + 20, badgeX - 24, badgeY + 29],
      [badgeX - 45, badgeY + 40, badgeX - 27, badgeY + 40],
      [badgeX - 38, badgeY + 60, badgeX - 24, badgeY + 51],
      [badgeX + badgeW + 38, badgeY + 20, badgeX + badgeW + 24, badgeY + 29],
      [badgeX + badgeW + 45, badgeY + 40, badgeX + badgeW + 27, badgeY + 40],
      [badgeX + badgeW + 38, badgeY + 60, badgeX + badgeW + 24, badgeY + 51]
    ].forEach(function (line) {
      ctx.beginPath();
      ctx.moveTo(line[0], line[1]);
      ctx.lineTo(line[2], line[3]);
      ctx.stroke();
    });

    if (assets.heart) {
      ctx.drawImage(
        assets.heart,
        452, 448, 360, 350,
        badgeX + 30, badgeY + 17, 44, 43
      );
    }

    ctx.fillStyle = BERRY;
    ctx.font = '400 29px ' + DISPLAY;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('Pre-order 3 days ahead', badgeX + 87, badgeY + 50);

    ctx.fillStyle = DOT;
    [mid - 24, mid, mid + 24].forEach(function (x) {
      ctx.beginPath();
      ctx.arc(x, 1622, 3.2, 0, Math.PI * 2);
      ctx.fill();
    });

    ctx.fillStyle = CARAMEL;
    ctx.font = '500 22px ' + MONO;
    ctx.textAlign = 'center';
    ctx.fillText('@fofa.porto', mid, 1670);

    if (slideModel.slideCount > 1) {
      ctx.fillStyle = 'rgba(109,50,30,.64)';
      ctx.font = '500 15px ' + MONO;
      ctx.textAlign = 'right';
      ctx.fillText(
        slideModel.slideIndex + ' / ' + slideModel.slideCount,
        CONTENT_RIGHT,
        1670
      );
    }
    ctx.restore();
  }

  function paintSlide(ctx, slideModel, assets, rand) {
    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, W, H);
    paperTexture(ctx, rand);
    drawHeader(ctx, slideModel.title, assets, rand);
    drawItems(ctx, slideModel.items);
    drawFooter(ctx, slideModel, assets);
  }

  function fontsReady() {
    if (!document.fonts || !document.fonts.load) return Promise.resolve();
    return Promise.all([
      document.fonts.load('400 92px "DM Serif Display"'),
      document.fonts.load('400 58px "Allura"'),
      document.fonts.load('400 47px "DM Serif Display"'),
      document.fonts.load('400 19px "IBM Plex Mono"'),
      document.fonts.load('600 24px "IBM Plex Mono"')
    ]).catch(function () { /* browser font fallback */ });
  }

  function render(opts) {
    opts = opts || {};
    var title = opts.title || 'Menu';
    var rawItems = opts.items || [];
    var models = buildItemModels(rawItems);
    var chunks = packSlides(models);
    var slideCount = chunks.length;
    var dpr = Math.min(3, Math.max(2, window.devicePixelRatio || 1));
    var seed = seedFrom(title + '|' + rawItems.map(function (it) {
      return it.id || it.name;
    }).join(','));

    return Promise.all([fontsReady(), assetsReady()]).then(function (ready) {
      var assets = ready[1];
      var slides = [];

      for (var idx = 0; idx < chunks.length; idx++) {
        var canvas = document.createElement('canvas');
        canvas.width = Math.round(W * dpr);
        canvas.height = Math.round(H * dpr);
        var ctx = canvas.getContext('2d');
        ctx.scale(dpr, dpr);

        paintSlide(ctx, {
          title: title,
          items: chunks[idx],
          slideIndex: idx + 1,
          slideCount: slideCount
        }, assets, rng(seed + idx));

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
