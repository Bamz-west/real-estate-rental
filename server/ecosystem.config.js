module.exports = {
    apps: [
        {
            name: "havyn-prod",
            script: "dist/src/index.js",
            instances: 1,
            env: {
                NODE_ENV: "production",
                PORT: 3001,
            },
            env_file: ".env.production",
            max_memory_restart: "500M",
            log_date_format: "YYYY-MM-DD HH:mm:ss",
        },
        {
            name: "havyn-dev",
            script: "dist/src/index.js",
            instances: 1,
            env: {
                NODE_ENV: "development",
                PORT: 3002,
            },
            env_file: ".env.development",
            max_memory_restart: "300M",
            log_date_format: "YYYY-MM-DD HH:mm:ss",
        },
    ],
};
