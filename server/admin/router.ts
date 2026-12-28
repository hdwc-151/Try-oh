import { Router } from 'express'
import type { AdminService } from './admin-service.js'
import type { SocialService } from '../social/social-service.js'
import { AuthError } from '../auth/auth-service.js'

export const createAdminRouter=(service:AdminService,social?:SocialService)=>{
  const router=Router()
  router.get('/summary',async(request,response,next)=>{try{response.json(await service.summary(request.authUser))}catch(error){next(error)}})
  router.get('/users',async(request,response,next)=>{try{response.json(await service.users(request.authUser,{search:typeof request.query.q==='string'?request.query.q:undefined,role:typeof request.query.role==='string'?request.query.role:undefined,status:typeof request.query.status==='string'?request.query.status:undefined,limit:request.query.limit,offset:request.query.offset}))}catch(error){next(error)}})
  router.patch('/users/:id',async(request,response,next)=>{try{response.json(await service.updateUser(request.authUser,String(request.params.id),{role:request.body.role,status:request.body.status,creditBalance:request.body.creditBalance,subscriptionPlan:request.body.subscriptionPlan,kocTrusted:request.body.kocTrusted}))}catch(error){next(error)}})
  router.get('/audit',async(request,response,next)=>{try{response.json(await service.audit(request.authUser))}catch(error){next(error)}})
  router.get('/moderation/reports',async(request,response,next)=>{
    try{
      if(!social)throw new AuthError(501,'Chưa bật module cộng đồng.')
      response.json({items:await service.moderationReports(request.authUser,social)})
    }catch(error){next(error)}
  })
  router.post('/moderation/reports/:id',async(request,response,next)=>{
    try{
      if(!social)throw new AuthError(501,'Chưa bật module cộng đồng.')
      await service.moderate(request.authUser,social,String(request.params.id),request.body??{})
      response.status(204).end()
    }catch(error){next(error)}
  })
  return router
}
