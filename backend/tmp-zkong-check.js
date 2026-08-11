const { ZkongProvider } = require('./src/modules/providers/zkong.provider');

(async () => {
  try {
    const provider = new ZkongProvider({
      baseUrl: 'https://esl-eu.zkong.com',
      language: 'en',
      account: 'aldana',
      password: 'aldana@0916'
    });

    const result = await provider.authenticate();
    console.log('RESULT_START');
    console.log(JSON.stringify(result));
    console.log('RESULT_END');
  } catch (error) {
    console.log('ERROR_START');
    console.log(error && error.stack ? error.stack : String(error));
    console.log('ERROR_END');
    process.exit(1);
  }
})();
