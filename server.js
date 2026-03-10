// DNA GAME Multiplayer Server
// Co-op mode: 4 players max, one enzyme per player

const WebSocket = require("ws");
const wss = new WebSocket.Server({ port: process.env.PORT || 3000 });

console.log("DNA GAME server running...");

// Enzyme roles in order
const ROLES = ["Helicase", "Primase", "Polymerase", "Ligase"];

// Shared game state
let gameState = {
  dna: [],            // will be filled by first client
  score: 0,
  timeLeft: 300,
  players: {},        // socket.id → { role, name }
  started: false
};

// Assign incremental IDs
let nextId = 1;

// Broadcast helper
function broadcast(data) {
  const msg = JSON.stringify(data);
  wss.clients.forEach(client => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(msg);
    }
  });
}

// Reset when empty
function resetGame() {
  gameState = {
    dna: [],
    score: 0,
    timeLeft: 300,
    players: {},
    started: false
  };
  nextId = 1;
  console.log("Game reset (no players left)");
}

wss.on("connection", (ws) => {
  ws.id = nextId++;
  console.log("Player connected:", ws.id);

  // Assign role
  const currentPlayers = Object.keys(gameState.players).length;
  let assignedRole = null;

  if (currentPlayers < 4) {
    assignedRole = ROLES[currentPlayers];
  } else {
    assignedRole = "Spectator";
  }

  gameState.players[ws.id] = {
    role: assignedRole,
    name: "Player " + ws.id
  };

  // Send initial state + role
  ws.send(JSON.stringify({
    type: "welcome",
    id: ws.id,
    role: assignedRole,
    state: gameState
  }));

  // Notify others
  broadcast({
    type: "player_joined",
    id: ws.id,
    role: assignedRole,
    players: gameState.players
  });

  // Handle messages from clients
  ws.on("message", (msg) => {
    let data;
    try { data = JSON.parse(msg); }
    catch { return; }

    // Update player name
    if (data.type === "set_name") {
      gameState.players[ws.id].name = data.name;
      broadcast({
        type: "players_update",
        players: gameState.players
      });
    }

    // First client sends DNA layout
    if (data.type === "init_dna" && gameState.dna.length === 0) {
      gameState.dna = data.dna;
      broadcast({ type: "dna_update", dna: gameState.dna });
    }

    // Game actions (break bond, place primer, add base, seal gap)
    if (data.type === "action") {
      // Update shared state
      if (data.update) {
        Object.assign(gameState, data.update);
      }

      // Broadcast action to all players
      broadcast({
        type: "action",
        from: ws.id,
        role: gameState.players[ws.id].role,
        action: data.action,
        update: data.update
      });
    }
  });

  // Handle disconnect
  ws.on("close", () => {
    console.log("Player disconnected:", ws.id);
    delete gameState.players[ws.id];

    broadcast({
      type: "player_left",
      id: ws.id,
      players: gameState.players
    });

    // Reset if empty
    if (Object.keys(gameState.players).length === 0) {
      resetGame();
    }
  });
});
