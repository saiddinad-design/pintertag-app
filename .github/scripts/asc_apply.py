v=api('GET',f"/v1/appStoreVersions/{ver['id']}")['data']['attributes']
print('STATE',v['versionString'],v['appStoreState'],v.get('appVersionState'),v['releaseType'])
print('BUILD',api('GET',f"/v1/appStoreVersions/{ver['id']}/build")['data']['attributes']['version'])
