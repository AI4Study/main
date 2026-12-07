import test from 'node:test';
import assert from 'node:assert/strict';
import {listProviderModels,modelIds,modelsEndpoint} from '../src/core/provider.mjs';

test('model list uses the OpenAI models path beside the chat endpoint',()=>{
  assert.equal(modelsEndpoint('https://api.openai.com/v1'),'https://api.openai.com/v1/models');
  assert.equal(modelsEndpoint('https://api.deepseek.com'),'https://api.deepseek.com/models');
  assert.equal(modelsEndpoint('https://api.example.com/v1/chat/completions'),'https://api.example.com/v1/models');
});

test('model ids come from data or models and stay unique',()=>{
  assert.deepEqual(modelIds({data:[{id:'deepseek-chat'},{id:'deepseek-chat'},'deepseek-reasoner']}),['deepseek-chat','deepseek-reasoner']);
  assert.deepEqual(modelIds({models:['kimi-k3']}),['kimi-k3']);
});

test('listing models sends the key and returns the ids',async()=>{
  const models=await listProviderModels({baseUrl:'https://api.example.com/v1',apiKey:'secret-key',fetcher:async(url,options)=>{
    assert.equal(url,'https://api.example.com/v1/models');
    assert.equal(options.headers.Authorization,'Bearer secret-key');
    return {ok:true,status:200,text:async()=>JSON.stringify({data:[{id:'demo-model'}]})};
  }});
  assert.deepEqual(models,['demo-model']);
});
