const path = require("path");
const dotenv = require("dotenv");

const prodEnv = dotenv.config({ path: path.resolve(__dirname, ".env.production") }).parsed || {};
const devEnv = dotenv.config({ path: path.resolve(__dirname, ".env.development") }).parsed || {};

module.exports = {
    apps: [
        {
            name: "havyn-prod",
            script: "dist/src/index.js",
            instances: 1,
            env: {
                ...prodEnv,
                NODE_ENV: "production",
                PORT: 80,
            },
            max_memory_restart: "500M",
            log_date_format: "YYYY-MM-DD HH:mm:ss",
        },
        {
            name: "havyn-dev",
            script: "dist/src/index.js",
            instances: 1,
            env: {
                ...devEnv,
                NODE_ENV: "development",
                PORT: 8080,
            },
            max_memory_restart: "300M",
            log_date_format: "YYYY-MM-DD HH:mm:ss",
        },
    ],
};
