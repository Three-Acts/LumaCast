declare module "virtual:three-acts-staging" {
  const snapshot: import("./staging").StagingSnapshot | undefined;
  export default snapshot;
}
