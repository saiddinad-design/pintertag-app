r=api('POST','/v1/appStoreVersionReleaseRequests',json={'data':{'type':'appStoreVersionReleaseRequests','relationships':{'appStoreVersion':{'data':{'type':'appStoreVersions','id':ver['id']}}}}})
print('RELEASE', 'OK' if r is not None else 'FAILED')
time.sleep(15)
v=api('GET',f"/v1/appStoreVersions/{ver['id']}")['data']['attributes']
print('STATE',v['versionString'],v['appStoreState'])
