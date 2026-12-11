export default {
    preset: 'ts-jest',
    testEnvironment: 'node',
    moduleFileExecutions: ['ts', 'js', 'json'],
    testMatch: ['<rootDir>/test/**/?(*.)test.ts'],
    transform: {
        '^.+\\.ts$': 'ts-jest',
    },
    reporters: [
        'default',
        ['jest-junit', { outputDirectory: 'test_results/jest/' }],
        ['./node_modules/jest-html-reporter', { outputPath: 'test_results/unit-test-reports.html'}]
    ]
}