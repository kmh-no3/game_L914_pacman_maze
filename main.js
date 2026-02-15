(() => {
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');

  const topbar = document.getElementById('topbar');
  const howto = document.getElementById('howto');

  howto.innerHTML = `
  ・矢印キー：移動　・R：リスタート<br>
  ・ドット（小さい点）を全て食べるとクリア<br>
  ・ゴーストに当たるとゲームオーバー（簡易AI）
  `;

  const W = 19, H = 21;
  const raw = [
    "###################",
    "#........#........#",
    "#.###.###.#.###.###",
    "#.................#",
    "#.###.#.#####.#.###",
    "#.....#...#...#...#",
    "#####.### # ###.####",
    "    #.#       #.#   ",
    "#####.# ## ## #.####",
    "#...... #GG# ......#",
    "#####.# ##### #.####",
    "    #.#       #.#   ",
    "#####.# ##### #.####",
    "#........#........#",
    "#.###.###.#.###.###",
    "#...#........#....#",
    "###.#.#.#####.#.###",
    "#.....#...#...#...#",
    "#.######### ########",
    "#.................#",
    "###################",
  ].map(s => s.padEnd(W, ' ')).slice(0,H);

  function buildGrid() {
    const g = [];
    let pellets = 0;
    for (let y=0;y<H;y++){
      const row=[];
      for (let x=0;x<W;x++){
        let c = raw[y][x] || ' ';
        if (c==='G') c=' ';
        if (c==='.' ) pellets++;
        row.push(c);
      }
      g.push(row);
    }
    return {g, pellets};
  }

  let grid, pelletsLeft;
  let player, ghost, state;

  function reset() {
    const built = buildGrid();
    grid = built.g;
    pelletsLeft = built.pellets;

    // Player start near bottom-left
    player = {x:1.5, y:19.5, dir:{x:0,y:0}, next:{x:0,y:0}, speed:6};
    // Ghost start center
    ghost  = {x:9.5, y:9.5, dir:{x:1,y:0}, speed:5.2, cooldown:0};

    state = {score:0, over:false, win:false};
    updateTopbar();
  }

  function updateTopbar(){
    topbar.innerHTML = '';
    const kpi = document.createElement('div');
    kpi.className='kpi';
    kpi.innerHTML = `
      <span>Score: <b style="color:var(--text)">${state.score}</b></span>
      <span>Pellets: <b style="color:var(--text)">${pelletsLeft}</b></span>
      <span>Status: <b style="color:${state.over? 'var(--danger)' : state.win? 'var(--good)' : 'var(--accent)'}">${state.over?'GAME OVER': state.win?'CLEAR':'PLAY'}</b></span>
    `;
    const btn = document.createElement('button');
    btn.textContent = 'Restart (R)';
    btn.onclick = reset;
    topbar.appendChild(kpi);
    topbar.appendChild(btn);
  }

  function isWall(tx, ty){
    if (tx<0||ty<0||tx>=W||ty>=H) return true;
    return grid[ty][tx] === '#';
  }
  function eatPellet(){
    const tx = Math.floor(player.x);
    const ty = Math.floor(player.y);
    if (grid[ty][tx] === '.'){
      grid[ty][tx] = ' ';
      pelletsLeft--;
      state.score += 10;
      if (pelletsLeft<=0){
        state.win=true;
      }
      updateTopbar();
    }
  }

  function setDir(dx,dy){
    player.next = {x:dx,y:dy};
  }

  window.addEventListener('keydown', (e)=>{
    if (e.key === 'ArrowLeft') setDir(-1,0);
    if (e.key === 'ArrowRight') setDir(1,0);
    if (e.key === 'ArrowUp') setDir(0,-1);
    if (e.key === 'ArrowDown') setDir(0,1);
    if (e.key.toLowerCase() === 'r') reset();
  });

  function canMove(x,y,dx,dy){
    const nx = x + dx*0.45;
    const ny = y + dy*0.45;
    const tx = Math.floor(nx);
    const ty = Math.floor(ny);
    return !isWall(tx,ty);
  }

  function stepEntity(ent, dt){
    const sp = ent.speed * dt;
    const dx = ent.dir.x, dy = ent.dir.y;
    if (!canMove(ent.x, ent.y, dx, dy)) return;
    ent.x += dx*sp;
    ent.y += dy*sp;
  }

  function tryTurnPlayer(){
    const dx = player.next.x, dy = player.next.y;
    if (dx===0 && dy===0) return;
    // allow turning near tile center
    const cx = Math.abs((player.x % 1) - 0.5);
    const cy = Math.abs((player.y % 1) - 0.5);
    if (cx < 0.18 && cy < 0.18){
      if (canMove(player.x, player.y, dx, dy)){
        player.dir = {x:dx,y:dy};
      }
    }
  }

  function ghostAI(dt){
    ghost.cooldown -= dt;
    // choose direction at intersections
    const cx = Math.abs((ghost.x % 1) - 0.5);
    const cy = Math.abs((ghost.y % 1) - 0.5);
    if (cx < 0.18 && cy < 0.18 && ghost.cooldown <= 0){
      const dirs = [
        {x:1,y:0},{x:-1,y:0},{x:0,y:1},{x:0,y:-1}
      ].filter(d => canMove(ghost.x, ghost.y, d.x, d.y));

      // avoid immediate reverse if possible
      const rev = {x:-ghost.dir.x, y:-ghost.dir.y};
      let options = dirs.filter(d => !(d.x===rev.x && d.y===rev.y));
      if (options.length===0) options = dirs;

      // pick direction that reduces manhattan distance (with randomness)
      options.sort((a,b)=>{
        const da = Math.abs((ghost.x+a.x) - player.x) + Math.abs((ghost.y+a.y) - player.y);
        const db = Math.abs((ghost.x+b.x) - player.x) + Math.abs((ghost.y+b.y) - player.y);
        return da - db;
      });
      // occasional random
      const pick = (Math.random()<0.18 && options.length>1) ? options[Math.floor(Math.random()*options.length)] : options[0];
      ghost.dir = {x:pick.x,y:pick.y};
      ghost.cooldown = 0.12;
    }
  }

  function checkCollision(){
    const dx = player.x - ghost.x;
    const dy = player.y - ghost.y;
    if (Math.hypot(dx,dy) < 0.55){
      state.over = true;
      updateTopbar();
    }
  }

  function draw(){
    ctx.clearRect(0,0,canvas.width, canvas.height);
    const scale = Math.min(canvas.width/(W), canvas.height/(H));
    const ox = (canvas.width - W*scale)/2;
    const oy = (canvas.height - H*scale)/2;

    // walls
    for (let y=0;y<H;y++){
      for (let x=0;x<W;x++){
        const c = grid[y][x];
        const px = ox + x*scale;
        const py = oy + y*scale;
        if (raw[y][x] === '#'){
          ctx.fillStyle = 'rgba(93,214,255,.35)';
          ctx.fillRect(px,py,scale,scale);
        } else {
          ctx.fillStyle = 'rgba(255,255,255,.03)';
          ctx.fillRect(px,py,scale,scale);
        }
        if (c === '.'){
          ctx.fillStyle = 'rgba(255,255,255,.9)';
          ctx.beginPath();
          ctx.arc(px+scale/2, py+scale/2, scale*0.08, 0, Math.PI*2);
          ctx.fill();
        }
      }
    }

    // player
    const ppx = ox + player.x*scale;
    const ppy = oy + player.y*scale;
    ctx.fillStyle = 'rgba(99,255,155,.95)';
    ctx.beginPath();
    ctx.arc(ppx, ppy, scale*0.35, 0, Math.PI*2);
    ctx.fill();

    // ghost
    const gpx = ox + ghost.x*scale;
    const gpy = oy + ghost.y*scale;
    ctx.fillStyle = 'rgba(255,93,122,.92)';
    ctx.beginPath();
    ctx.arc(gpx, gpy, scale*0.35, 0, Math.PI*2);
    ctx.fill();

    if (state.over || state.win){
      ctx.fillStyle = 'rgba(0,0,0,.55)';
      ctx.fillRect(0,0,canvas.width, canvas.height);
      ctx.fillStyle = 'white';
      ctx.font = 'bold 42px system-ui';
      ctx.textAlign='center';
      ctx.fillText(state.win ? 'CLEAR!' : 'GAME OVER', canvas.width/2, canvas.height/2);
      ctx.font = '16px system-ui';
      ctx.fillText('Rキー or Restartで再開', canvas.width/2, canvas.height/2 + 34);
    }
  }

  let last = performance.now();
  function loop(now){
    const dt = Math.min(0.033, (now-last)/1000);
    last = now;

    if (!state.over && !state.win){
      tryTurnPlayer();
      stepEntity(player, dt);
      eatPellet();
      ghostAI(dt);
      stepEntity(ghost, dt);
      checkCollision();
    }
    draw();
    requestAnimationFrame(loop);
  }

  reset();
  requestAnimationFrame(loop);
})();
