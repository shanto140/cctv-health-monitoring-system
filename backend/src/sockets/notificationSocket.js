let ioInstance = null;

export const initNotificationSocket = (io) => {
  ioInstance = io;

  io.on("connection", (socket) => {
    socket.on("join", (data) => {
      if (data?.role && data?.id) {
        socket.join(`${data.role}_${data.id}`);
      }
    });

    socket.on("disconnect", () => {});
  });
};

export const emitToUser = (role, id, event, payload) => {
  if (!ioInstance || !role || !id) return;
  ioInstance.to(`${role}_${id}`).emit(event, payload);
};
