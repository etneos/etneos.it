/* Multiplayer adapter for the existing Nineteen10 board. */
const BACKEND_URL = 'https://nineteen10-backend.onrender.com';
let socket = null;
let currentRoomId = null;
let currentPlayerId = null;
let currentPlayerRole = null;
let isConnected = false;
let myHand = [];
let lastDrawnCardValue = null;

const ROLE_ORDER = ['alpha', 'beta', 'lambda', 'delta'];
const ROLE_DISPLAY_NAMES = { alpha: 'α', beta: 'β', lambda: 'λ', delta: 'δ' };
const PANEL_BY_SEAT = ['Player1', 'Player2', 'Player3'];
const SUITS = ['picche', 'fiori', 'quadri', 'cuori'];
const SUIT_CODES = { picche: 'P', fiori: 'F', quadri: 'Q', cuori: 'C' };
const CARD_NAMES = ['', 'uno', 'due', 'tre', 'quattro', 'cinque', 'sei', 'sette', 'otto', 'nove', 'dieci'];

function cardDetails(value) {
    const numberValue = Number(value);
    if (!Number.isInteger(numberValue) || numberValue < 1 || numberValue > 40) return null;
    const suit = SUITS[Math.floor((numberValue - 1) / 10)];
    const number = ((numberValue - 1) % 10) + 1;
    return { seme: suit, numero: number, img: `js/img/${CARD_NAMES[number]}${SUIT_CODES[suit]}.GIF` };
}

function updateMyHand(hand) {
    if (!Array.isArray(hand)) return;
    myHand = hand.slice();
    window.myHand = myHand;

    // A draw temporarily gives the player five cards. Show the original four
    // until the player chooses which one to replace.
    const visibleHand = hand.slice(0, 4);
    visibleHand.forEach((value, index) => {
        const card = cardDetails(value);
        const image = document.querySelector(`img[name="plx${index + 1}"]`);
        if (!card || !image) return;
        image.src = card.img;
        image.dataset.card = String(value);
        image.title = `Carta: ${value}`;
        if (typeof pl1 !== 'undefined') {
            pl1[index] = { seme: card.seme, numero: card.numero, img: card.img, scartato: '' };
        }
    });
    const scoreLabel = document.getElementById('YOU');
    if (scoreLabel && visibleHand.length === 4) {
        const total = visibleHand.reduce((sum, value) => sum + cardDetails(value).numero, 0);
        scoreLabel.textContent = `${scoreLabel.textContent.split(' ')[0]} ${total}`;
    }
}

function setPendingCard(value) {
    lastDrawnCardValue = value == null ? null : Number(value);
    window.lastDrawnCardValue = lastDrawnCardValue;
    const card = cardDetails(lastDrawnCardValue);
    const image = document.getElementById('youestraz');
    if (!card || !image) return;
    image.src = card.img;
    image.dataset.card = String(lastDrawnCardValue);
    image.title = `Carta estratta: ${lastDrawnCardValue}`;
    image.style.visibility = 'visible';
    image.style.opacity = '1';
    if (typeof seed !== 'undefined') seed = card.seme;
    if (typeof num !== 'undefined') num = card.numero;
}

function updateConnectionStatus(connected) {
    isConnected = connected;
    const status = document.getElementById('connection-status');
    if (status) {
        status.textContent = connected ? '🟢 Connesso' : '🔴 Disconnesso';
        status.style.color = connected ? 'green' : 'red';
    }
}

function showNotification(message, type = 'info') {
    console.log(`[${type.toUpperCase()}] ${message}`);
}

function getPlayerElement(otherRole) {
    const myIndex = ROLE_ORDER.indexOf(currentPlayerRole);
    const otherIndex = ROLE_ORDER.indexOf(otherRole);
    if (myIndex < 0 || otherIndex < 0 || myIndex === otherIndex) return null;
    return document.getElementById(PANEL_BY_SEAT[(otherIndex - myIndex + 4) % 4 - 1]);
}

function renderPlayers(state) {
    if (!currentPlayerRole || !state) return;
    const players = state.players || state.otherPlayers || [];
    PANEL_BY_SEAT.forEach(id => {
        const panel = document.getElementById(id);
        if (!panel) return;
        const name = panel.querySelector('.plname');
        if (name) name.textContent = '';
        panel.querySelectorAll('img.retro').forEach(image => { image.style.display = 'none'; image.style.opacity = '1'; });
    });
    players.filter(player => player.role !== currentPlayerRole).forEach(player => {
        const panel = getPlayerElement(player.role);
        if (!panel) return;
        const name = panel.querySelector('.plname');
        if (name) name.textContent = `${player.name} (${ROLE_DISPLAY_NAMES[player.role] || player.role})`;
        panel.querySelectorAll('img.retro').forEach((image, index) => {
            image.style.display = index < (player.handSize || 0) ? 'block' : 'none';
        });
    });
}

function updatePlayerList(state) {
    const target = document.getElementById('players-waiting');
    if (!target || !state) return;
    const players = state.players || [];
    target.innerHTML = `<p><strong>Giocatori connessi: ${state.playerCount || players.length}/4</strong></p>` +
        players.map(player => `<p>• ${player.name} (${ROLE_DISPLAY_NAMES[player.role] || player.role})</p>`).join('');
    renderPlayers(state);
}

function updateGameState(state) {
    if (!state) return;
    if (state.myPlayer) {
        currentPlayerRole = state.myPlayer.role;
        updateMyHand(state.myPlayer.hand || []);
        setPendingCard(state.myPlayer.pendingCard);
        const label = document.getElementById('YOU');
        if (label) label.textContent = `${state.myPlayer.name} (${ROLE_DISPLAY_NAMES[state.myPlayer.role] || state.myPlayer.role})`;
    }
    renderPlayers(state);
}

function requestGameState() {
    if (!socket || !isConnected || !currentPlayerId) return;
    socket.emit('get-game-state', {}, response => {
        if (response && response.success) updateGameState(response.gameState);
    });
}

function joinGame(playerName) {
    if (!socket || !isConnected) {
        showNotification('Non connesso al server', 'error');
        return;
    }
    const input = document.getElementById('room-id');
    currentRoomId = (input && input.value.trim()) || currentRoomId;
    socket.emit('join-room', { roomId: currentRoomId, playerName }, response => {
        if (!response || !response.success) {
            showNotification(`Errore: ${response ? response.message : 'risposta non valida'}`, 'error');
            return;
        }
        currentPlayerId = response.playerId;
        currentPlayerRole = response.role;
        updateGameState(response.gameState);
        const join = document.getElementById('join-button');
        const name = document.getElementById('player-name');
        if (join) join.disabled = true;
        if (name) name.disabled = true;
    });
}

function startGame() {
    if (!socket || !isConnected) return showNotification('Non connesso al server', 'error');
    socket.emit('start-game', {}, response => {
        if (!response || !response.success) showNotification(`Errore: ${response ? response.message : 'risposta non valida'}`, 'error');
    });
}

function drawCard() {
    if (!socket || !isConnected || !currentPlayerId) return showNotification('Non connesso al server', 'error');
    if (lastDrawnCardValue !== null) return showNotification('Sostituisci prima la carta che hai pescato', 'error');
    socket.emit('draw-card', {}, response => {
        if (!response || !response.success) {
            showNotification(`Errore: ${response ? response.message : 'risposta non valida'}`, 'error');
            return;
        }
        setPendingCard(response.card);
        updateMyHand(response.playerHand);
        const deck = document.getElementById('mazzos');
        if (deck) deck.dataset.deckSize = response.deckSize == null ? '' : response.deckSize;
    });
}

function substituteCard(cardPosition, newCard) {
    if (!socket || !isConnected || !currentPlayerId) return showNotification('Non connesso al server', 'error');
    if (lastDrawnCardValue === null) return showNotification('Pesca una carta prima di sostituirne una', 'error');
    socket.emit('substitute-card', { cardPosition, newCard: lastDrawnCardValue }, response => {
        if (!response || !response.success) {
            showNotification(`Errore: ${response ? response.message : 'risposta non valida'}`, 'error');
            return;
        }
        updateMyHand(response.playerHand);
        lastDrawnCardValue = null;
        window.lastDrawnCardValue = null;
        const drawnImage = document.getElementById('youestraz');
        if (drawnImage) drawnImage.style.visibility = 'hidden';
        // Keep the legacy game model in step with the authoritative server hand.
        const chosen = response.playerHand[cardPosition];
        const card = cardDetails(chosen);
        if (card && typeof pl1 !== 'undefined') pl1[cardPosition] = { seme: card.seme, numero: card.numero, img: card.img, scartato: '' };
    });
}

function initializeSocket() {
    if (typeof io !== 'function') return;
    socket = io(BACKEND_URL, { reconnection: true, reconnectionDelay: 1000, reconnectionDelayMax: 5000, reconnectionAttempts: 5 });
    socket.on('connect', () => {
        updateConnectionStatus(true);
        // Socket.IO may reconnect; restore membership and authoritative state.
        if (currentRoomId && currentPlayerId) {
            const playerName = document.getElementById('player-name')?.value.trim();
            if (playerName) joinGame(playerName);
        }
    });
    socket.on('disconnect', () => updateConnectionStatus(false));
    socket.on('player-joined', data => {
        updatePlayerList(data.publicState);
        showNotification(`${data.playerName} si è unito al gioco`);
    });
    socket.on('player-left', data => {
        updatePlayerList(data.publicState);
        showNotification(`${data.playerName} ha lasciato il gioco`);
    });
    socket.on('ready-to-start', () => {
        const button = document.getElementById('start-button');
        if (button) button.disabled = false;
    });
    socket.on('game-started', data => {
        if (typeof currentRound !== 'undefined') currentRound = data.currentRound;
        const setup = document.getElementById('game-setup-panel');
        const board = document.getElementById('game-board');
        if (setup) setup.style.display = 'none';
        if (board) board.style.display = 'block';
        requestGameState();
    });
    socket.on('card-drawn-by-player', data => {
        const panel = getPlayerElement(data.playerRole);
        if (panel) {
            panel.style.opacity = '0.65';
            setTimeout(() => { panel.style.opacity = '1'; }, 300);
        }
        if (data.deckSize != null) updateDeckSize(data.deckSize);
    });
    socket.on('card-substituted-by-player', data => {
        const panel = getPlayerElement(data.playerRole);
        const cards = panel && panel.querySelectorAll('img.retro');
        const image = cards && cards[data.position];
        if (image) {
            image.style.opacity = '0.5';
            setTimeout(() => { image.style.opacity = '1'; }, 300);
        }
        // Refresh public hand counts/state after the opponent's action.
        requestGameState();
    });
    socket.on('connect_error', error => showNotification(`Errore di connessione: ${error.message}`, 'error'));
}

function updateDeckSize(size) {
    const deck = document.getElementById('mazzos');
    if (deck && size != null) deck.dataset.deckSize = String(size);
}

window.addEventListener('load', () => {
    initializeSocket();
    const params = new URLSearchParams(window.location.search);
    const roomInput = document.getElementById('room-id');
    const roomFromUrl = params.get('room');
    if (roomFromUrl && roomInput) {
        roomInput.value = roomFromUrl;
        roomInput.disabled = true;
    }

    // The existing HTML keeps its single-player inline click handlers. Replace
    // only these entry points so the original board continues to be used.
    window.estrai = drawCard;
    window.sostituzione = position => {
        const index = Number(position) - 1;
        if (index < 0 || index > 3 || lastDrawnCardValue === null) return;
        substituteCard(index, lastDrawnCardValue);
    };
});
