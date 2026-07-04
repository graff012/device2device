import { WebSocketServer } from "ws";
const PORT = 3001;
const wss = new WebSocketServer({ port: PORT });
wss.on("listening", () => {
    console.log(`WebSocket server listening on port ${PORT}`);
});
wss.on("connection", (socket) => {
    console.log("New connection");
    socket.on("message", (data) => {
        console.log("Message received:", data.toString());
    });
    socket.send(JSON.stringify({ type: "welcome", message: "Connected!" }));
});
