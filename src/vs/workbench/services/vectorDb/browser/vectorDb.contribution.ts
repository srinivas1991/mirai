/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { registerSingleton, InstantiationType } from '../../../../platform/instantiation/common/extensions.js';
import { IVectorDbService, VectorDbService } from '../common/vectorDbService.js';

// Register the Vector Database Service as a singleton
registerSingleton(IVectorDbService, VectorDbService, InstantiationType.Delayed);








