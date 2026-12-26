// @vitest-environment node
import { describe } from 'vitest'
import { MemoryKocRepository } from './koc-repository.js'
import { describeKocRepositoryContract, KOC_ID, OTHER_ID } from './__tests__/repository-contract.js'

describe('MemoryKocRepository', () => {
  describeKocRepositoryContract(async () => {
    const repository = new MemoryKocRepository()
    repository.owners.set(KOC_ID, { name: 'KOC', email: 'koc@example.com', trusted: false })
    repository.owners.set(OTHER_ID, { name: 'Other', email: 'other@example.com', trusted: false })
    return {
      repository,
      trust: async userId => { const owner = repository.owners.get(userId); if (owner) owner.trusted = true },
      publish: async post => repository.insert(post),
      follow: async () => undefined,
      block: async () => undefined,
      hideOnSocial: async postId => { repository.socialHidden.add(postId) },
      deleteAccount: async userId => repository.deleteUserData(userId),
      close: async () => undefined,
    }
  })
})
