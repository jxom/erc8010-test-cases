import * as assert from 'node:assert'
import * as test from 'node:test'
import {
  Abi,
  AbiFunction,
  AbiParameters,
  type Address,
  Hash,
  Hex,
  Value,
} from 'ox'
import {
  type Account,
  type Authorization,
  type Chain,
  type Client,
  createClient,
  http,
  type PublicActions,
  publicActions,
  type Transport,
  walletActions,
} from 'viem'
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts'
import Eoa from './contracts/out/Eoa.sol/Eoa.json' with { type: 'json' }
import EoaOptional from './contracts/out/EoaOptional.sol/EoaOptional.json' with {
  type: 'json',
}

const abi = Abi.from([
  'function initialize()',
  'function isInitialized() returns (bool)',
  'function isValidSignature(bytes32,bytes) returns (bytes4)',
])
const account = privateKeyToAccount(process.env.PRIVATE_KEY)
const client = createClient({
  account,
  chain: null as unknown as Chain,
  pollingInterval: 2_000,
  transport: http(process.env.RPC_URL),
})
  .extend(publicActions)
  .extend(walletActions)
const MAGIC =
  '0x8010801080108010801080108010801080108010801080108010801080108010'

let delegation: `0x${string}`
let delegation_withInit: `0x${string}`

test.before(async () => {
  {
    const hash = await client.deployContract({
      abi,
      bytecode: EoaOptional.bytecode.object as `0x${string}`,
    })
    const { contractAddress } = await client.waitForTransactionReceipt({ hash })
    delegation = contractAddress!
  }

  {
    const hash = await client.deployContract({
      abi,
      bytecode: Eoa.bytecode.object as `0x${string}`,
    })
    const { contractAddress } = await client.waitForTransactionReceipt({ hash })
    delegation_withInit = contractAddress!
  }
})

test.test('delegated', async () => {
  const account = privateKeyToAccount(generatePrivateKey())

  // Delegate.
  const authorization = await client.signAuthorization({
    account,
    address: delegation,
  })

  const hash_tx = await client.sendTransaction({
    authorizationList: [authorization],
    gas: 1_000_000n,
  })
  await client.waitForTransactionReceipt({
    hash: hash_tx,
  })

  // Verify (success).
  {
    const digest = Hash.keccak256('0xdeadbeef')
    const signature = await account.sign({
      hash: digest,
    })
    const valid = await verify(client, {
      address: account.address,
      digest,
      signature,
    })
    assert.equal(valid, '0x1626ba7e')
  }

  // Verify (failure).
  {
    const signature = await account.sign({
      hash: Hash.keccak256('0xcafebabe'),
    })
    const valid = await verify(client, {
      address: account.address,
      digest: Hash.keccak256('0xdeadbeef'),
      signature,
    })
    assert.equal(valid, '0xffffffff')
  }
})

test.test('delegated: with init data', async () => {
  const account = privateKeyToAccount(generatePrivateKey())

  // Delegate.
  const authorization = await client.signAuthorization({
    account,
    address: delegation_withInit,
  })
  const hash_tx = await client.sendTransaction({
    authorizationList: [authorization],
    gas: 1_000_000n,
  })
  await client.waitForTransactionReceipt({
    hash: hash_tx,
  })

  // Verify (failure).
  {
    const digest = Hash.keccak256('0xdeadbeef')
    const signature = await account.sign({
      hash: digest,
    })
    const valid = await verify(client, {
      address: account.address,
      digest,
      signature,
    })
    assert.equal(valid, '0xffffffff')
  }

  // Initialize.
  {
    const hash = await client.writeContract({
      address: account.address,
      abi,
      functionName: 'initialize',
    })
    await client.waitForTransactionReceipt({
      hash,
    })
  }

  // Verify (success).
  {
    const digest = Hash.keccak256('0xdeadbeef')
    const signature = await account.sign({
      hash: digest,
    })
    const valid = await verify(client, {
      address: account.address,
      digest,
      signature,
    })
    assert.equal(valid, '0x1626ba7e')
  }
})

test.test('delegated: with init data, wrapped signature', async () => {
  const account = privateKeyToAccount(generatePrivateKey())

  // Delegate.
  const authorization = await client.signAuthorization({
    account,
    address: delegation_withInit,
  })
  const hash_tx = await client.sendTransaction({
    authorizationList: [authorization],
    gas: 1_000_000n,
  })
  await client.waitForTransactionReceipt({
    hash: hash_tx,
  })

  // Verify (failure).
  {
    const digest = Hash.keccak256('0xdeadbeef')
    const signature = wrapSignature(
      await account.sign({
        hash: digest,
      }),
      { authorization },
    )
    const valid = await verify(client, {
      address: account.address,
      digest,
      signature,
    })
    assert.equal(valid, '0xffffffff')
  }

  // Initialize.
  {
    const hash = await client.writeContract({
      address: account.address,
      abi,
      functionName: 'initialize',
    })
    await client.waitForTransactionReceipt({
      hash,
    })
  }

  // Verify (success).
  {
    const digest = Hash.keccak256('0xdeadbeef')
    const signature = wrapSignature(
      await account.sign({
        hash: digest,
      }),
      { authorization },
    )
    const valid = await verify(client, {
      address: account.address,
      digest,
      signature,
    })
    assert.equal(valid, '0x1626ba7e')
  }
})

test.test('predelegated', async () => {
  const account = privateKeyToAccount(generatePrivateKey())

  const authorization = await client.signAuthorization({
    account,
    address: delegation,
  })

  const digest = Hash.keccak256('0xdeadbeef')

  const signature = wrapSignature(
    await account.sign({
      hash: digest,
    }),
    { authorization },
  )

  const valid = await verify(client, {
    address: account.address,
    digest,
    signature,
  })

  assert.equal(valid, '0x1626ba7e')
})

test.test('predelegated: with init data', async () => {
  const account = privateKeyToAccount(generatePrivateKey())

  const authorization = await client.signAuthorization({
    account,
    address: delegation_withInit,
  })
  const initData = AbiFunction.encodeData(
    AbiFunction.fromAbi(abi, 'initialize'),
  )

  const digest = Hash.keccak256('0xdeadbeef')

  // Verify (failure).
  {
    const signature = wrapSignature(
      await account.sign({
        hash: digest,
      }),
      { authorization },
    )
    const valid = await verify(client, {
      address: account.address,
      digest,
      signature,
    })
    assert.equal(valid, '0xffffffff')
  }

  // Initialize.
  {
    const hash = await client.writeContract({
      address: account.address,
      abi,
      functionName: 'initialize',
    })
    await client.waitForTransactionReceipt({
      hash,
    })
  }

  // Verify (success).
  {
    const signature = wrapSignature(
      await account.sign({
        hash: digest,
      }),
      { authorization, initData },
    )
    const valid = await verify(client, {
      address: account.address,
      digest,
      signature,
    })
    assert.equal(valid, '0x1626ba7e')
  }
})

test.test('predelegated: invalidate nonce (failure)', async () => {
  const account = privateKeyToAccount(generatePrivateKey())

  const authorization = await client.signAuthorization({
    account,
    address: delegation,
  })

  const digest = Hash.keccak256('0xdeadbeef')

  const signature = wrapSignature(
    await account.sign({
      hash: digest,
    }),
    { authorization },
  )

  // Fund account.
  {
    const hash = await client.sendTransaction({
      to: account.address,
      value: Value.fromEther('0.0001'),
    })
    await client.waitForTransactionReceipt({
      hash,
    })
  }

  // Invalidate nonce.
  {
    const hash = await client.sendTransaction({
      account,
      to: '0x0000000000000000000000000000000000000000',
    })
    await client.waitForTransactionReceipt({
      hash,
    })
  }

  const valid = await verify(client, {
    address: account.address,
    digest,
    signature,
  })

  assert.equal(valid, '0xffffffff')
})

test.test('predelegated: invalidate delegation (failure)', async () => {
  const account = privateKeyToAccount(generatePrivateKey())

  const authorization = await client.signAuthorization({
    account,
    address: delegation,
  })

  const digest = Hash.keccak256('0xdeadbeef')

  const signature = wrapSignature(
    await account.sign({
      hash: digest,
    }),
    { authorization },
  )

  // Re-delegate.
  {
    const authorization = await client.signAuthorization({
      account,
      address: delegation_withInit,
    })
    const hash = await client.sendTransaction({
      authorizationList: [authorization],
      gas: 1_000_000n,
    })
    await client.waitForTransactionReceipt({
      hash,
    })
  }

  const valid = await verify(client, {
    address: account.address,
    digest,
    signature,
  })

  assert.equal(valid, '0xffffffff')
})

export function wrapSignature(
  signature: `0x${string}`,
  options: {
    authorization: Authorization<number, true>
    initData?: Hex.Hex | undefined
  },
) {
  const { authorization, initData } = options
  const authorization_encoded = AbiParameters.encodePacked(
    ['uint256', 'address', 'uint256', 'uint8', 'bytes32', 'bytes32'],
    [
      BigInt(authorization.chainId),
      authorization.address,
      BigInt(authorization.nonce),
      authorization.yParity ?? 0,
      authorization.r,
      authorization.s,
    ],
  )
  const suffix = AbiParameters.encodePacked(
    ['bytes', 'bytes'],
    [authorization_encoded, initData ?? '0x'],
  )
  const suffixLength = Hex.fromNumber(Hex.size(suffix), { size: 32 })
  return Hex.concat(signature, suffix, suffixLength, MAGIC)
}

export function unwrapSignature(wrappedSignature: `0x${string}`) {
  const suffixLength = Hex.toNumber(Hex.slice(wrappedSignature, -64, -32))
  const suffix = Hex.slice(wrappedSignature, -suffixLength - 64, -64)
  const signature = Hex.slice(wrappedSignature, 0, -suffixLength - 64)

  const chainId = Hex.toNumber(Hex.slice(suffix, 0, 32))
  const delegation = Hex.slice(suffix, 32, 52)
  const nonce = Hex.toNumber(Hex.slice(suffix, 52, 84))
  const yParity = Hex.toNumber(Hex.slice(suffix, 84, 85))
  const r = Hex.slice(suffix, 85, 117)
  const s = Hex.slice(suffix, 117, 149)

  const authorization = {
    address: delegation,
    chainId,
    nonce,
    yParity,
    r,
    s,
  } as const
  const initData = (() => {
    try {
      return Hex.slice(suffix, 149)
    } catch {
      return undefined
    }
  })()

  return { authorization, initData, signature }
}

export async function verify(
  client: Client<
    Transport,
    Chain | undefined,
    Account | undefined,
    undefined,
    PublicActions
  >,
  options: {
    address: Address.Address
    digest: Hex.Hex
    signature: `0x${string}`
  },
) {
  const { address, digest, signature: wrappedSignature } = options

  // Check if `wrappedSignature` ends with MAGIC.
  const hasMagic = Hex.slice(wrappedSignature, -32) === MAGIC

  // If MAGIC is not found, perform standard ERC-1271 verification.
  if (!hasMagic)
    return await client
      .readContract({
        address,
        abi,
        functionName: 'isValidSignature',
        args: [digest, wrappedSignature],
      })
      .catch(() => '0xffffffff')

  // Unwrap signature.
  const { authorization, initData, signature } =
    unwrapSignature(wrappedSignature)

  // Check if already delegated
  const code = await client.getCode({
    address,
  })
  // If already delegated, perform standard ERC-1271 verification.
  if (code === Hex.concat('0xef0100', authorization.address))
    return await client
      .readContract({
        address,
        abi,
        functionName: 'isValidSignature',
        args: [digest, signature],
      })
      .catch(() => '0xffffffff')

  // Simulate delegation and validate
  const results = await client.multicall({
    authorizationList: [authorization],
    blockTag: 'pending',
    contracts: [
      ...(initData
        ? [
            {
              address,
              abi,
              functionName: 'initialize',
            },
          ]
        : []),
      {
        address,
        abi,
        functionName: 'isValidSignature',
        args: [digest, signature],
      },
    ],
    multicallAddress: '0xcA11bde05977b3631167028862bE2a173976CA11',
  })
  return results[results.length - 1]?.result ?? '0xffffffff'
}
