function readEnv(name) {
  const value = import.meta.env?.[name];
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

export const runtimeConfig = Object.freeze({
  apiBaseUrl: readEnv("VITE_BARKALMO_API_BASE_URL"),
  appEnvironment: readEnv("MODE") ?? "development"
});
