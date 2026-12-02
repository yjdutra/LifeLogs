// AsyncStorage nativo não existe no Jest: usa o mock oficial do pacote.
jest.mock("@react-native-async-storage/async-storage", () =>
  require("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);

// Armazenamento seguro nativo também não existe no Jest: um mapa em memória por teste.
jest.mock("expo-secure-store", () => {
  const mapa = new Map();
  return {
    getItemAsync: jest.fn(async (k) => (mapa.has(k) ? mapa.get(k) : null)),
    setItemAsync: jest.fn(async (k, v) => void mapa.set(k, v)),
    deleteItemAsync: jest.fn(async (k) => void mapa.delete(k)),
  };
});
