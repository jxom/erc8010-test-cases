# ERC-8010 Test Cases

Test cases for [ERC-8010: Pre-delegated Signature Verification](https://github.com/jxom/ERCs/blob/885d5c405609d8816b70ac8230b7567a6d9eecfa/ERCS/erc-8010.md).

Intended to be upstreamed into [Ox](https://github.com/wevm/ox) & [Viem](https://github.com/wevm/viem).

```sh
curl -L https://foundry.paradigm.xyz | bash && foundryup  # Install anvil
anvil --fork-url https://eth.merkle.io                    # Start anvil
cp .env.example .env                                      # Copy .env.example to .env
pnpm test                                                 # Run tests
```