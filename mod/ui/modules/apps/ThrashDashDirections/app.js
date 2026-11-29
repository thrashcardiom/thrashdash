// ThrashDash directions: the next turn of the BeamNG.Earth GPS route, near the top of the game screen. The words come ready from
// the game side (lua/ge/extensions/thrashdash/directions.lua) in the "ThrashDashDirections" hook; this only draws them. The panel
// is one drawing (SVG), so it keeps its shape at whatever size the app is made in the UI Apps editor. Hidden with no route.
// While a route is set, the speaker button in its corner opens the spoken directions' settings: off or a voice, and the volume. The game side keeps
// them and decides what is said (voice.lua); each message says how they are now. This plays the recordings it names, since sounds
// played by the browser in the game are not muffled in the in-car view as the game's own are.
// Text is put in with textContent, never as markup: street and stop names are other people's text.
angular.module('beamng.apps')
.directive('thrashdashDirections', [function () {
  var NS = 'http://www.w3.org/2000/svg'
  var W = 600
  var FONT = "'Noto Sans', 'Segoe UI', Roboto, Arial, sans-serif"
  // how far each arrow turns, in degrees from straight on
  var TURN = { 'straight': 0, 'slight left': -45, 'left': -90, 'sharp left': -135, 'slight right': 45, 'right': 90, 'sharp right': 135 }

  function el (name, attrs, parent, text) {
    var e = document.createElementNS(NS, name)
    for (var k in attrs) e.setAttribute(k, attrs[k])
    if (text !== undefined) e.textContent = text
    if (parent) parent.appendChild(e)
    return e
  }

  // An arrow in a 100 x 100 box: a stem coming up from the bottom, bending the way it goes, with its head.
  function arrow (parent, kind, x, y, size, colour) {
    var g = el('g', { transform: 'translate(' + x + ' ' + y + ') scale(' + size / 100 + ')', fill: 'none', stroke: colour, 'stroke-width': 11, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'data-arrow': kind }, parent)
    var head = function (px, py, deg) {
      el('path', { d: 'M-17 8L0 -12L17 8Z', fill: colour, stroke: colour, 'stroke-width': 6, transform: 'translate(' + px + ' ' + py + ') rotate(' + deg + ')' }, g)
    }
    if (kind === 'arrive') { // a flag
      el('path', { d: 'M28 92V12' }, g)
      el('path', { d: 'M28 14H80L66 32L80 50H28Z', fill: colour }, g)
    } else if (kind === 'roundabout') {
      el('path', { d: 'M50 94V72' }, g)
      el('circle', { cx: 50, cy: 50, r: 21 }, g)
      el('path', { d: 'M65 35L74 26' }, g)
      head(77, 23, 45)
    } else if (kind === 'uturn') {
      el('path', { d: 'M68 92V44A20 20 0 0 0 28 44V60' }, g)
      head(28, 66, 180)
    } else {
      var deg = TURN[kind] || 0
      if (deg === 0) {
        el('path', { d: 'M50 92V26' }, g)
        head(50, 20, 0)
      } else {
        var rad = deg * Math.PI / 180
        // a sharp turn comes back down, so its stem stands to one side to leave room for the head
        var sharp = Math.abs(deg) > 100
        var stem = sharp ? (deg > 0 ? 30 : 70) : 50
        var bendY = sharp ? 28 : 52
        var reach = sharp ? 40 : 30
        var at = function (far) { return [+(stem + Math.sin(rad) * far).toFixed(1), +(bendY - Math.cos(rad) * far).toFixed(1)] }
        var end = at(reach)
        var tip = at(reach + 6)
        el('path', { d: 'M' + stem + ' 92V' + bendY + 'L' + end[0] + ' ' + end[1] }, g)
        head(tip[0], tip[1], deg)
      }
    }
    return g
  }

  // Words in at most `most` lines of about `width` letters; what does not fit ends in an ellipsis.
  function wrap (text, width, most) {
    var lines = ['']
    String(text).split(' ').forEach(function (word) {
      var line = lines[lines.length - 1]
      if (!line) lines[lines.length - 1] = word
      else if (line.length + 1 + word.length <= width) lines[lines.length - 1] = line + ' ' + word
      else lines.push(word)
    })
    if (lines.length > most) {
      lines.length = most
      lines[most - 1] += '…'
    }
    return lines.map(function (l) { return l.length > width + 1 ? l.slice(0, width) + '…' : l })
  }

  function draw (svg, data) {
    while (svg.firstChild) svg.removeChild(svg.firstChild)
    if (!data || !data.show) {
      svg.style.display = 'none'
      return
    }
    svg.style.display = ''
    var back = el('rect', { x: 0, y: 0, width: W, height: 10, rx: 16, fill: 'rgba(12,16,24,0.82)' }, svg)
    var write = function (x, y, size, text, extra) {
      var attrs = { x: x, y: y, 'font-size': size, 'font-family': FONT, fill: '#fff' }
      for (var k in extra) attrs[k] = extra[k]
      return el('text', attrs, svg, text)
    }
    var y = 12
    if (data.planning) {
      write(W / 2, y + 44, 38, data.planning, { 'text-anchor': 'middle', 'font-weight': 700, fill: '#7fd4ff' })
      y += 64
    } else if (data.text) {
      arrow(svg, data.arrow, 18, y, 96, '#35c2ff')
      write(132, y + 46, 48, data.distance || '', { 'font-weight': 700 })
      var lines = wrap(data.text, 36, 2)
      lines.forEach(function (line, i) { write(132, y + 80 + i * 30, 25, line) })
      y += Math.max(104, 92 + (lines.length - 1) * 30)
      if (data['then']) {
        write(132, y + 16, 20, wrap(data['then'], 46, 1)[0], { fill: '#aab6c8' })
        y += 26
      }
      var lanes = data.lanes
      if (lanes && lanes.length) {
        var widths = lanes.map(function (lane) { return Math.max(1, lane.arrows.length) * 34 + 12 })
        var total = widths.reduce(function (a, b) { return a + b }, 0) + (lanes.length - 1) * 8
        var scale = Math.min(1, (W - 24) / total)
        var row = el('g', { transform: 'translate(' + (W - total * scale) / 2 + ' ' + (y + 8) + ') scale(' + scale + ')' }, svg)
        var x = 0
        lanes.forEach(function (lane, i) {
          el('rect', { x: x, y: 0, width: widths[i], height: 46, rx: 7, fill: lane.use ? 'rgba(53,194,255,0.35)' : 'none', stroke: lane.use ? '#35c2ff' : '#56627a', 'stroke-width': 2, 'data-lane': lane.use ? 'use' : 'no' }, row)
          lane.arrows.forEach(function (kind, j) { arrow(row, kind, x + 6 + j * 34, 6, 34, lane.use ? '#ffffff' : '#69758c') })
          x += widths[i] + 8
        })
        y += 62
      }
    } else if (data.far) {
      arrow(svg, 'straight', 18, y, 76, '#35c2ff')
      write(112, y + 50, 32, data.far, { 'font-weight': 600 })
      y += 82
    }
    if (data.stop) {
      el('rect', { x: 18, y: y + 8, width: 5, height: 28, fill: '#ffb020' }, svg)
      write(34, y + 30, 23, wrap(data.stop, 48, 1)[0])
      y += 42
    }
    var height = y + 8
    back.setAttribute('height', height)
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + height)
  }

  // A speaker, with sound coming from it or crossed out.
  function speaker (on) {
    var icon = el('svg', { width: 20, height: 20, viewBox: '0 0 24 24', fill: 'none', stroke: '#fff', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'data-sound': on ? 'on' : 'off' })
    el('path', { d: 'M4 9H8L13 5V19L8 15H4Z', fill: '#fff' }, icon)
    el('path', { d: on ? 'M16.5 8.5A5 5 0 0 1 16.5 15.5M19 6A8.5 8.5 0 0 1 19 18' : 'M16 9L22 15M22 9L16 15' }, icon)
    return icon
  }

  // Plays each recording the game side names. Only ThrashDash's own recordings; `refused` is told when the browser will not play.
  // Each recording also gets a line in beamng.log (thrashdash_voice_app): started, finished, or why the browser would not play it,
  // so a drive shows whether what the game side asked for was heard. (Only the recording's name and the browser's error name go
  // into the line of Lua, and both are checked to be plain letters first.)
  function report (text) {
    if (!/^[A-Za-z0-9_ .,:=()-]+$/.test(text)) return
    bngApi.engineLua('log("I", "thrashdash_voice_app", "' + text + '")')
  }

  // How a recording reaches the player. Played straight from the game's files, the game's browser often fails to load the short
  // ones ("Turn right": media error 4, the first time or on a replay, while longer ones play; seen in the game, and the same file
  // that played once failed the next time, so it is the loading and not the file). So each recording's bytes are read once, whole,
  // and kept: the player is given that copy in memory, which it never has to fetch again. If they cannot be read, the file is played
  // straight as before. `done(url, straight)` is called with the address to play (at once when it is already known), and `straight`
  // when reading the bytes was tried and failed.
  function keeper () {
    var kept = {}
    var get = function (src, done) {
      var entry = kept[src]
      if (entry && entry.url) return done(entry.url)
      if (entry) return entry.waiting.push(done)
      var XHR = typeof XMLHttpRequest === 'function' ? XMLHttpRequest : null
      var makeUrl = typeof URL !== 'undefined' && URL.createObjectURL
      if (!XHR || !makeUrl) return done(src)
      entry = kept[src] = { waiting: [done] }
      var finish = function (blob) {
        var url = null
        try { if (blob && blob.size > 0) url = URL.createObjectURL(blob) } catch (e) { url = null }
        if (url) entry.url = url
        else delete kept[src] // (tried again next time; this time the file is played straight)
        entry.waiting.forEach(function (f) { f(url || src, !url) })
      }
      try {
        var x = new XHR()
        x.open('GET', src)
        x.responseType = 'blob'
        x.onload = function () { finish((x.status === 200 || x.status === 0) ? x.response : null) }
        x.onerror = function () { finish(null) }
        x.send()
      } catch (e) {
        finish(null)
      }
    }
    // a copy that failed is read again next time
    get.drop = function (src) {
      var entry = kept[src]
      if (!entry || !entry.url) return
      delete kept[src]
      try { URL.revokeObjectURL(entry.url) } catch (e) {}
    }
    return get
  }

  // A recording is loaded once and played again from then on. Should a copy still fail (a media error, or NotSupportedError when
  // played), it is thrown away, its bytes read again, and it is tried once more at once.
  function player (refused) {
    var held = {}
    var bytes = keeper()
    var load = function (src, url, clip) {
      var audio = new Audio(url)
      if (audio.addEventListener) {
        audio.addEventListener('ended', function () { audio.wanted = 0; report('finished ' + clip) })
        audio.addEventListener('error', function () {
          report('could not load ' + clip + ' (media error ' + ((audio.error && audio.error.code) || '?') + ')')
          if (held[src] !== audio) return
          delete held[src]
          bytes.drop(src)
          if (audio.wanted) start(src, clip, audio.wanted, false) // (it was to be heard now: once more, freshly loaded)
        })
      }
      return audio
    }
    var start = function (src, clip, volume, retry) {
      bytes(src, function (url, straight) {
        var audio = held[src]
        if (!audio || audio.error) audio = held[src] = load(src, url, clip)
        audio.wanted = retry ? volume : 0 // (an error now is answered by one fresh try, not more)
        audio.volume = volume
        audio.currentTime = 0
        var playing = audio.play()
        if (playing && playing.then) {
          playing.then(function () {
            refused(false)
            report('playing ' + clip + ' at volume ' + audio.volume + (straight ? ' (from the file: its bytes could not be read)' : ''))
          }, function (e) {
            var name = String((e && e.name) || 'unknown error').replace(/[^A-Za-z]/g, '')
            if (name === 'NotAllowedError') refused(true)
            if (retry && name !== 'NotAllowedError' && name !== 'AbortError' && held[src] === audio) {
              report('could not play ' + clip + ': ' + name + ', loading it again')
              delete held[src]
              bytes.drop(src)
              start(src, clip, volume, false)
              return
            }
            report('could not play ' + clip + ': ' + name)
          })
        }
      })
    }
    return function (sound) {
      var src = sound && sound.src
      if (typeof src !== 'string' || !/^\/art\/sound\/thrashdash\/[a-z0-9-]+\/[a-z0-9_]+\.ogg$/.test(src)) return
      start(src, src.slice(src.lastIndexOf('/') + 1, -4), Math.max(0, Math.min(1, Number(sound.volume) || 0)), true)
    }
  }

  // The speaker button and its menu, in the app's top right corner. Returns the function that brings them up to date.
  function soundControls (host) {
    var button = function (parent, text, action) {
      var b = document.createElement('button')
      b.textContent = text
      b.style.cssText = 'font:13px/18px ' + FONT + ';color:#fff;background:rgba(70,84,108,0.9);border:0;border-radius:4px;padding:2px 9px;margin:0;cursor:pointer;text-align:left;flex:none;'
      b.addEventListener('click', action)
      parent.appendChild(b)
      return b
    }
    var tell = function (call) {
      bngApi.engineLua('if thrashdash_directions then thrashdash_directions.' + call + ' end')
    }
    var toggle = button(host, '', function () { menu.style.display = menu.style.display === 'none' ? 'flex' : 'none' })
    toggle.style.cssText += 'position:absolute;top:5px;right:5px;width:34px;height:30px;padding:4px 7px;'
    toggle.title = 'Spoken directions'
    toggle.style.display = 'none' // (nothing of the app shows until there is a route)
    var menu = document.createElement('div')
    menu.style.cssText = 'position:absolute;top:37px;right:5px;max-height:calc(100% - 40px);overflow-y:auto;flex-direction:column;gap:2px;padding:4px;background:rgba(12,16,24,0.97);border-radius:7px;min-width:200px;'
    menu.style.display = 'none'
    host.appendChild(menu)
    var drawn = null
    return function (sound, routeShown) {
      var state = JSON.stringify(sound || null)
      var show = !!sound && routeShown
      toggle.style.display = show ? '' : 'none'
      if (!show) menu.style.display = 'none'
      if (!sound || state === drawn) return
      drawn = state
      while (toggle.firstChild) toggle.removeChild(toggle.firstChild)
      toggle.appendChild(speaker(sound.voice !== 'off'))
      while (menu.firstChild) menu.removeChild(menu.firstChild)
      var choices = [{ id: 'off', label: 'Voice off' }].concat(sound.voices || [])
      choices.forEach(function (choice) {
        if (!/^[a-z0-9-]+$/.test(choice.id)) return // (it goes into a line of Lua)
        var chosen = choice.id === sound.voice
        var b = button(menu, (chosen ? '\u2713 ' : '\u2003 ') + choice.label, function () { tell('setVoice("' + choice.id + '")') })
        if (chosen) b.style.background = 'rgba(53,150,220,0.95)'
      })
      var row = document.createElement('div')
      row.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:6px;color:#fff;font:13px/18px ' + FONT + ';flex:none;'
      menu.appendChild(row)
      var volume = Math.round((sound.volume || 1) * 10)
      var step = function (by) { return function () { tell('setVolume(' + (Math.max(1, Math.min(10, volume + by)) / 10).toFixed(1) + ')') } }
      button(row, '\u2212', step(-1)).title = 'Quieter'
      var shown = document.createElement('span')
      shown.textContent = 'Volume ' + volume * 10 + '%'
      row.appendChild(shown)
      button(row, '+', step(1)).title = 'Louder'
    }
  }

  return {
    template: '<div class="bngApp" style="width:100%;height:100%;background:transparent;box-shadow:none;overflow:hidden;position:relative;"></div>',
    replace: true,
    link: function (scope, element) {
      'use strict'
      var svg = el('svg', { width: '100%', height: '100%', preserveAspectRatio: 'xMidYMin meet' })
      svg.style.display = 'none'
      element[0].appendChild(svg)
      var sound = soundControls(element[0])
      // (a browser may want one click before it plays anything by itself: the speaker button says so, and the click is that click)
      var play = player(function (refused) {
        var button = element[0].children[1]
        if (!button) return
        button.style.background = refused ? 'rgba(200,120,20,0.95)' : 'rgba(70,84,108,0.9)'
        button.title = refused ? 'Click once to allow the voice to be heard' : 'Spoken directions'
      })
      scope.$on('ThrashDashVoice', function (event, data) { play(data) })
      var shown = null
      scope.$on('ThrashDashDirections', function (event, data) {
        var next = JSON.stringify(data)
        if (next === shown) return
        shown = next
        draw(svg, data)
        sound(data && data.sound, !!(data && data.show))
      })
      var say = function (what) {
        bngApi.engineLua('if thrashdash_directions then thrashdash_directions.' + what + '() end')
      }
      say('hello')
      var again = setInterval(function () { say('hello') }, 3000)
      scope.$on('$destroy', function () { clearInterval(again); say('bye') })
    }
  }
}])
