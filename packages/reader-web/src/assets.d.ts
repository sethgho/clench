/** Asset URLs resolved by the app's bundler (Vite). */
declare module "*.woff2?url" {
  const url: string
  export default url
}
