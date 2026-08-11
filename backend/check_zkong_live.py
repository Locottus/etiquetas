import asyncio
import json
import sys
from pathlib import Path

sys.path.append(str(Path(__file__).resolve().parent))

from src.modules.providers.zkong.provider import ZkongProvider

async def main():
    provider = ZkongProvider({
        'baseUrl': 'https://esl-eu.zkong.com',
        'language': 'en',
        'account': 'aldana',
        'password': 'aldana@0916'
    })

    try:
        result = await provider.authenticate()
        print('RESULT_START')
        print(json.dumps(result))
        print('RESULT_END')
    except Exception as exc:
        print('ERROR_START')
        print(str(exc))
        print('ERROR_END')
        raise

asyncio.run(main())
