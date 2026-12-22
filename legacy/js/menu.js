/*
 * Instagram story cake menus. The visual is intentionally fixed to the Fofa
 * template; content is grouped by cake type and split into story-safe pages.
 */
window.Menu = (function () {

  var W = 1080;
  var H = 1920;
  var MAX_ITEMS_PER_SLIDE = 5;

  var HEADER_BASE = 350;
  var ARCH_CENTER_X = W / 2;
  var ARCH_CENTER_Y = 285;
  var ARCH_RADIUS = 245;
  var CONTENT_LEFT = 160;
  var CONTENT_RIGHT = 920;
  var CONTENT_WIDTH = CONTENT_RIGHT - CONTENT_LEFT;
  var BODY_TOP = 455;
  var ITEM_HEIGHT = 200;
  var SECTION_HEADING_HEIGHT = 62;

  /* Anchor the preorder block in the visual footer rather than leaving a
     large empty band below it. */
  var FOOTER_BADGE_Y = H - 245;
  var FOOTER_DOTS_Y = H - 156;
  var FOOTER_TEXT_Y = H - 114;
  var BODY_HEIGHT = FOOTER_BADGE_Y - BODY_TOP - 34;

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
      /* A CDN or file:// origin may otherwise let the image display while
         tainting the poster canvas, which makes toDataURL() throw. Request
         CORS-safe pixels and verify them before using the decoration. */
      if (src.slice(0, 5) !== 'data:') image.crossOrigin = 'anonymous';
      image.onload = function () { resolve(exportSafeImage(image) ? image : null); };
      image.onerror = function () { resolve(null); };
      image.src = src;
    });
  }

  function exportSafeImage(image) {
    try {
      var test = document.createElement('canvas');
      test.width = 1;
      test.height = 1;
      var ctx = test.getContext('2d');
      if (!ctx) return false;
      ctx.drawImage(image, 0, 0, 1, 1);
      test.toDataURL('image/png');
      return true;
    } catch (error) {
      return false;
    }
  }

  function assetsReady() {
    if (!assetPromise) {
      var embedded = window.MenuAssets || {};
      assetPromise = Promise.all([
        loadImage(embedded.logo || 'assets/fofa-seal.png?v=canvas-safe-1'),
        loadImage(embedded.heart || 'assets/fofa-heart.png?v=canvas-safe-1')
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

  function buildItemModels(items) {
    return items.map(function (item) {
      var parts = [];
      if (item.weightLabel) parts.push(item.weightLabel);
      if (item.price) parts.push(item.price);
      return {
        name: item.name || 'Untitled cake',
        type: item.type || 'cake',
        typeLabel: item.typeLabel || 'Cakes',
        metaLine: parts.join('  ·  '),
        description: item.description || ''
      };
    });
  }

  function buildSections(models, types) {
    var sections = [];
    var byType = {};

    (types || []).forEach(function (type) {
      if (!type || !type.value || byType[type.value]) return;
      var section = { type: type.value, label: type.label || type.value, items: [] };
      sections.push(section);
      byType[type.value] = section;
    });

    models.forEach(function (model) {
      var section = byType[model.type];
      if (!section) {
        section = { type: model.type, label: model.typeLabel, items: [] };
        sections.push(section);
        byType[model.type] = section;
      }
      section.items.push(model);
    });

    return sections.filter(function (section) { return section.items.length; });
  }

  /* Headings consume real vertical space. Pack by both item count and height
     so a heading is never orphaned and the footer safe area stays clear. */
  function packSlides(sections) {
    var slides = [];
    var slide = null;

    function nextSlide() {
      slide = { sections: [], itemCount: 0, usedHeight: 0 };
      slides.push(slide);
    }

    sections.forEach(function (section) {
      var offset = 0;
      while (offset < section.items.length) {
        if (!slide) nextSlide();

        var countByItems = MAX_ITEMS_PER_SLIDE - slide.itemCount;
        var countByHeight = Math.floor(
          (BODY_HEIGHT - slide.usedHeight - SECTION_HEADING_HEIGHT) / ITEM_HEIGHT
        );
        var count = Math.min(countByItems, countByHeight, section.items.length - offset);

        if (count < 1) {
          nextSlide();
          continue;
        }

        slide.sections.push({
          type: section.type,
          label: section.label,
          items: section.items.slice(offset, offset + count)
        });
        slide.itemCount += count;
        slide.usedHeight += SECTION_HEADING_HEIGHT + count * ITEM_HEIGHT;
        offset += count;

        if (offset < section.items.length) nextSlide();
      }
    });

    return slides.length ? slides : [{ sections: [], itemCount: 0, usedHeight: 0 }];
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

  function archCapPath(ctx, inset) {
    inset = inset || 0;
    var radius = ARCH_RADIUS - inset;
    var left = ARCH_CENTER_X - radius;
    var right = ARCH_CENTER_X + radius;
    var top = ARCH_CENTER_Y - radius;
    var base = HEADER_BASE + inset;
    var kappa = 0.5522847498;

    ctx.beginPath();
    ctx.moveTo(left, base);
    ctx.lineTo(left, ARCH_CENTER_Y);
    ctx.bezierCurveTo(
      left, ARCH_CENTER_Y - radius * kappa,
      ARCH_CENTER_X - radius * kappa, top,
      ARCH_CENTER_X, top
    );
    ctx.bezierCurveTo(
      ARCH_CENTER_X + radius * kappa, top,
      right, ARCH_CENTER_Y - radius * kappa,
      right, ARCH_CENTER_Y
    );
    ctx.lineTo(right, base);
    ctx.closePath();
  }

  function archBoundaryPath(ctx, inset) {
    inset = inset || 0;
    var radius = ARCH_RADIUS - inset;
    var left = ARCH_CENTER_X - radius;
    var right = ARCH_CENTER_X + radius;
    var top = ARCH_CENTER_Y - radius;
    var base = HEADER_BASE + inset;
    var kappa = 0.5522847498;

    ctx.beginPath();
    ctx.moveTo(0, base);
    ctx.lineTo(left, base);
    ctx.lineTo(left, ARCH_CENTER_Y);
    ctx.bezierCurveTo(
      left, ARCH_CENTER_Y - radius * kappa,
      ARCH_CENTER_X - radius * kappa, top,
      ARCH_CENTER_X, top
    );
    ctx.bezierCurveTo(
      ARCH_CENTER_X + radius * kappa, top,
      right, ARCH_CENTER_Y - radius * kappa,
      right, ARCH_CENTER_Y
    );
    ctx.lineTo(right, base);
    ctx.lineTo(W, base);
  }

  function drawFallbackLogo(ctx) {
    ctx.save();
    ctx.translate(W / 2, 169);
    ctx.strokeStyle = DOT;
    ctx.fillStyle = BERRY;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(0, -38);
    ctx.bezierCurveTo(19, -38, 33, -25, 33, -7);
    ctx.bezierCurveTo(35, 13, 20, 37, 0, 39);
    ctx.bezierCurveTo(-20, 37, -35, 13, -33, -7);
    ctx.bezierCurveTo(-33, -25, -19, -38, 0, -38);
    ctx.stroke();
    ctx.font = '400 24px ' + DISPLAY;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('fofa', 0, 7);
    ctx.restore();
  }

  function drawFallbackHeart(ctx, x, y) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = BERRY;
    ctx.beginPath();
    ctx.moveTo(0, 13);
    ctx.bezierCurveTo(-23, -3, -15, -21, 0, -10);
    ctx.bezierCurveTo(15, -21, 23, -3, 0, 13);
    ctx.fill();
    ctx.restore();
  }

  function drawHeader(ctx, assets, rand) {
    ctx.fillStyle = GLAZE;
    ctx.fillRect(0, 0, W, HEADER_BASE);

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, W, HEADER_BASE);
    ctx.clip();
    for (var i = 0; i < 360; i++) {
      var x = rand() * W;
      var y = rand() * (HEADER_BASE + 25);
      ctx.fillStyle = 'rgba(129,47,65,' + (0.014 + rand() * 0.024).toFixed(3) + ')';
      ctx.fillRect(x, y, rand() * 1.5 + 0.2, rand() * 1.5 + 0.2);
    }
    ctx.restore();

    /* The ivory arch is the signature frame from the selected concept. */
    archCapPath(ctx, 0);
    ctx.fillStyle = PAPER;
    ctx.fill();

    ctx.save();
    archCapPath(ctx, 0);
    ctx.clip();
    paperTexture(ctx, rand);
    ctx.restore();

    ctx.save();
    archBoundaryPath(ctx, 0);
    ctx.strokeStyle = BERRY;
    ctx.lineWidth = 2.4;
    ctx.stroke();
    archBoundaryPath(ctx, 10);
    ctx.strokeStyle = 'rgba(181,32,73,.5)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.restore();

    if (assets.logo) {
      if (assets.logo.naturalWidth <= 200) {
        ctx.drawImage(assets.logo, 482, 102, 116, 134);
      } else {
        ctx.drawImage(
          assets.logo,
          190, 100, 875, 1010,
          482, 102, 116, 134
        );
      }
    } else drawFallbackLogo(ctx);

    ctx.fillStyle = BERRY;
    ctx.font = '400 92px ' + DISPLAY;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('Menu', W / 2, 313);
  }

  function dottedRule(ctx, y, startX) {
    ctx.save();
    ctx.fillStyle = DOT;
    for (var x = startX || CONTENT_LEFT; x <= CONTENT_RIGHT; x += 9) {
      ctx.beginPath();
      ctx.arc(x, y, 2.1, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawSectionHeading(ctx, label, top) {
    ctx.save();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = BERRY;
    ctx.font = '400 31px ' + DISPLAY;
    ctx.fillText(label, CONTENT_LEFT, top + 34);

    var ruleStart = CONTENT_LEFT + ctx.measureText(label).width + 22;
    if (ruleStart < CONTENT_RIGHT - 20) dottedRule(ctx, top + 25, ruleStart);
    ctx.restore();
  }

  function drawItem(ctx, item, top) {
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = INK;
    ctx.font = '400 46px ' + DISPLAY;
    ctx.fillText(truncate(ctx, item.name, CONTENT_WIDTH), CONTENT_LEFT, top + 50);

    if (item.metaLine) {
      ctx.fillStyle = CARAMEL;
      ctx.font = '600 26px ' + MONO;
      ctx.fillText(truncate(ctx, item.metaLine, CONTENT_WIDTH), CONTENT_LEFT, top + 92);
    }

    if (item.description) {
      ctx.fillStyle = INK_SOFT;
      ctx.font = '400 18px ' + MONO;
      var lines = wrap(ctx, item.description, CONTENT_WIDTH, 2);
      for (var d = 0; d < lines.length; d++) {
        ctx.fillText(lines[d], CONTENT_LEFT, top + 132 + d * 23);
      }
    }
  }

  function drawSections(ctx, sections) {
    var cursor = BODY_TOP;
    sections.forEach(function (section) {
      drawSectionHeading(ctx, section.label, cursor);
      cursor += SECTION_HEADING_HEIGHT;

      section.items.forEach(function (item) {
        drawItem(ctx, item, cursor);
        cursor += ITEM_HEIGHT;
      });
    });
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

  function drawFooter(ctx, assets) {
    var badgeX = 350;
    var badgeY = FOOTER_BADGE_Y;
    var badgeW = 400;
    var badgeH = 70;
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
      if (assets.heart.naturalWidth <= 100) {
        ctx.drawImage(assets.heart, badgeX + 30, badgeY + 15, 40, 39);
      } else {
        ctx.drawImage(
          assets.heart,
          452, 448, 360, 350,
          badgeX + 30, badgeY + 15, 40, 39
        );
      }
    } else drawFallbackHeart(ctx, badgeX + 50, badgeY + 35);

    ctx.fillStyle = BERRY;
    ctx.font = '400 27px ' + DISPLAY;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('Pre-order 3 days ahead', badgeX + 82, badgeY + 45);

    ctx.fillStyle = DOT;
    [mid - 24, mid, mid + 24].forEach(function (x) {
      ctx.beginPath();
      ctx.arc(x, FOOTER_DOTS_Y, 3, 0, Math.PI * 2);
      ctx.fill();
    });

    ctx.fillStyle = CARAMEL;
    ctx.font = '500 20px ' + MONO;
    ctx.textAlign = 'center';
    ctx.fillText('@fofa.porto', mid, FOOTER_TEXT_Y);

    ctx.restore();
  }

  function paintSlide(ctx, slideModel, assets, rand) {
    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, W, H);
    paperTexture(ctx, rand);
    drawHeader(ctx, assets, rand);
    drawSections(ctx, slideModel.sections);
    drawFooter(ctx, assets);
  }

  function fontsReady() {
    if (!document.fonts || !document.fonts.load) return Promise.resolve();
    return Promise.all([
      document.fonts.load('400 92px "DM Serif Display"'),
      document.fonts.load('400 46px "DM Serif Display"'),
      document.fonts.load('400 18px "IBM Plex Mono"'),
      document.fonts.load('600 26px "IBM Plex Mono"')
    ]).catch(function () { /* browser font fallback */ });
  }

  function render(opts) {
    opts = opts || {};
    var rawItems = opts.items || [];
    var models = buildItemModels(rawItems);
    var chunks = packSlides(buildSections(models, opts.types));
    var slideCount = chunks.length;
    /* W × H already is the final Instagram Story resolution. Scaling it by
       the screen DPR creates oversized bitmaps (up to 3240 × 5760) and can
       exhaust Safari's canvas memory when several slides are kept for save
       and share. Render at the actual export size on every device. */
    var dpr = 1;
    var seed = seedFrom('fofa-menu|' + rawItems.map(function (it) {
      return (it.id || it.name) + '|' + (it.type || 'cake');
    }).join(','));

    return Promise.all([fontsReady(), assetsReady()]).then(function (ready) {
      var assets = ready[1];
      var slides = [];

      for (var idx = 0; idx < chunks.length; idx++) {
        var canvas = document.createElement('canvas');
        canvas.width = Math.round(W * dpr);
        canvas.height = Math.round(H * dpr);
        var ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Canvas is unavailable');
        ctx.scale(dpr, dpr);

        paintSlide(ctx, {
          sections: chunks[idx].sections,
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
